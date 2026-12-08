/*
 * store.js — the single source of truth for application data.
 *
 *   HB.store.state                       current state (never cache this object; read it fresh)
 *   HB.store.update(mutator, topics)     mutate, persist, then notify subscribers
 *   HB.store.save()                      persist only (for changes nobody needs to react to)
 *   HB.store.on(topic, handler)          subscribe to a topic (see HB.constants.TOPICS)
 *   HB.store.replace(nextState)          swap the whole state (backup import)
 *
 * Saved data is versioned (`schema`). To change the data shape, bump
 * SCHEMA_VERSION in constants.js and append an entry to MIGRATIONS below.
 */
(function () {
  const HB = (window.HB = window.HB || {});
  const { STORAGE_KEY, SCHEMA_VERSION, TOPICS, POMO_MODE, UTILITY_TABS } = HB.constants;

  function defaultState() {
    return {
      categories: [
        { id: 'cat-general', name: 'General', emoji: '🌐', color: '#38bdf8', hidden: false, isDefault: true },
        { id: 'cat-dev', name: 'Dev', emoji: '💻', color: '#a78bfa', hidden: false, isDefault: false },
        { id: 'cat-cloud', name: 'Cloud', emoji: '☁️', color: '#34d399', hidden: false, isDefault: false },
        { id: 'cat-docs', name: 'Docs', emoji: '📚', color: '#fbbf24', hidden: false, isDefault: false }
      ],
      shortcuts: [
        { id: 'sc-1', title: 'GitHub', url: 'https://github.com', desc: 'Repositories, Issues & Actions', categoryId: 'cat-dev', color: '#818cf8', emoji: '', iconData: '', target: 'default' },
        { id: 'sc-2', title: 'Kubernetes Docs', url: 'https://kubernetes.io/docs/home/', desc: 'Official K8s Reference', categoryId: 'cat-docs', color: '#38bdf8', emoji: '', iconData: '', target: 'default' },
        { id: 'sc-3', title: 'Docker Hub', url: 'https://hub.docker.com', desc: 'Container Registries', categoryId: 'cat-cloud', color: '#2dd4bf', emoji: '', iconData: '', target: 'default' },
        { id: 'sc-4', title: 'MDN Web Docs', url: 'https://developer.mozilla.org', desc: 'HTML, CSS & JS Reference', categoryId: 'cat-docs', color: '#fb923c', emoji: '', iconData: '', target: 'default' }
      ],
      settings: {
        theme: 'midnight',
        pattern: 'grid',
        density: 'cozy',
        groupByCategory: false,
        openNewTab: false,
        activeCategory: HB.constants.ALL_CATEGORIES,
        activeTab: 'board',
        utilityTabOrder: [...UTILITY_TABS],
        notes: [],
        activeNoteId: '',
        notesMode: 'split',
        notesSidebarOpen: true,
        notesSort: 'updated',
        notesView: 'all',
        todos: [],
        todoView: 'active',
        todoSort: 'manual',
        todoCompletedOpen: false,
        pomoSoundEnabled: true,
        pomoFocusSound: 'triad',
        pomoBreakSound: 'double-bell',
        pomoVolume: 65,
        pomoFocus: 25,
        pomoBreak: 5,
        pomoLongBreak: 15,
        pomoLongEvery: 4,
        pomoAutoStart: false,
        pomoCycleCompleted: 0,
        pomoMode: POMO_MODE.FOCUS,
        pomoSelectedTaskId: '',
        pomoDailyGoal: 4,
        pomoHistory: [],
        activeProfileId: 'prof-default'
      },
      collapsedSections: {},
      profiles: [
        { id: 'prof-default', name: 'Personal', categories: [], shortcuts: [], collapsedSections: {} }
      ]
    };
  }

  /* ---- Migrations: run in order for data saved with an older schema ---- */
  const LEGACY_SCHEMA = 4; // data saved before `schema` existed
  const MIGRATIONS = [
    {
      version: 5,
      run(state) {
        delete state.settings.workspaceOpen; // removed dead setting
      }
    },
    {
      version: 6,
      run(state) {
        if (!Array.isArray(state.profiles) || !state.profiles.length) {
          state.profiles = [{ id: 'prof-default', name: 'Personal', categories: [], shortcuts: [], collapsedSections: {} }];
        }
        if (!state.settings.activeProfileId) state.settings.activeProfileId = state.profiles[0].id;
      }
    },
    {
      version: 7,
      run(state) {
        if (!['today', 'active', 'upcoming', 'all', 'calendar'].includes(state.settings.todoView)) state.settings.todoView = 'active';
        if (!['manual', 'priority', 'dueDate', 'created'].includes(state.settings.todoSort)) state.settings.todoSort = 'manual';
        if (typeof state.settings.todoCompletedOpen !== 'boolean') state.settings.todoCompletedOpen = false;
      }
    },
    {
      version: 8,
      run(state) {
        if (typeof state.settings.notes === 'string') {
          const legacy = state.settings.notes.trim();
          state.settings.notes = legacy
            ? [normalizeNote({ title: 'Scratchpad', content: state.settings.notes, pinned: true })]
            : [];
        }
        if (!Array.isArray(state.settings.notes)) state.settings.notes = [];
        if (typeof state.settings.activeNoteId !== 'string') state.settings.activeNoteId = '';
        if (!['write', 'split', 'preview'].includes(state.settings.notesMode)) state.settings.notesMode = 'split';
        if (typeof state.settings.notesSidebarOpen !== 'boolean') state.settings.notesSidebarOpen = true;
        if (!['updated', 'created', 'title'].includes(state.settings.notesSort)) state.settings.notesSort = 'updated';
        if (!['all', 'pinned', 'daily'].includes(state.settings.notesView)) state.settings.notesView = 'all';
      }
    },
    {
      version: 9,
      run(state) {
        state.settings.utilityTabOrder = normalizeUtilityTabOrder(state.settings.utilityTabOrder);
      }
    }
  ];

  /** Turn arbitrary parsed JSON (saved data or an imported backup) into a valid state. */
  function normalize(parsed) {
    const defaults = defaultState();
    const state = {
      categories: Array.isArray(parsed.categories) && parsed.categories.length ? parsed.categories : defaults.categories,
      shortcuts: Array.isArray(parsed.shortcuts) ? parsed.shortcuts : [],
      settings: { ...defaults.settings, ...(parsed.settings || {}) },
      collapsedSections: parsed.collapsedSections || {},
      profiles: Array.isArray(parsed.profiles) && parsed.profiles.length ? parsed.profiles : defaults.profiles
    };
    const savedSchema = Number(parsed.schema) || LEGACY_SCHEMA;
    MIGRATIONS.filter(m => m.version > savedSchema).forEach(m => m.run(state));
    sanitize(state);
    return state;
  }

  function normalizeTodo(todo) {
    const raw = todo && typeof todo === 'object' ? todo : {};
    const done = !!raw.done;
    const priority = [0, 1, 2, 3].includes(Number(raw.priority)) ? Number(raw.priority) : 0;
    const recurrence = ['daily', 'weekdays', 'weekly', 'monthly'].includes(raw.recurrence) ? raw.recurrence : '';
    const dueDate = typeof raw.dueDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.dueDate) ? raw.dueDate : '';
    const myDayDate = typeof raw.myDayDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.myDayDate) ? raw.myDayDate : '';
    const tags = Array.isArray(raw.tags)
      ? [...new Set(raw.tags.map(t => String(t).toLowerCase().replace(/^#/, '').trim()).filter(Boolean))]
      : [];
    const subtasks = Array.isArray(raw.subtasks)
      ? raw.subtasks
          .map(sub => ({
            id: (sub && sub.id) || HB.dom.uid('sub'),
            text: String((sub && sub.text) || '').trim(),
            done: !!(sub && sub.done)
          }))
          .filter(sub => sub.text)
      : [];

    return {
      id: raw.id || HB.dom.uid('todo'),
      text: String(raw.text || '').trim() || 'Untitled task',
      done,
      createdAt: Number(raw.createdAt) || Date.now(),
      completedAt: done ? (Number(raw.completedAt) || Date.now()) : null,
      priority,
      dueDate,
      myDayDate,
      recurrence,
      tags,
      boardId: typeof raw.boardId === 'string' ? raw.boardId : '',
      pomoTarget: Math.max(0, Math.min(20, Math.floor(Number(raw.pomoTarget) || 0))),
      notes: typeof raw.notes === 'string' ? raw.notes : '',
      subtasks
    };
  }

  function normalizeNote(note) {
    const raw = note && typeof note === 'object' ? note : {};
    const now = Date.now();
    const tags = Array.isArray(raw.tags)
      ? [...new Set(raw.tags.map(t => String(t).toLowerCase().replace(/^#/, '').trim()).filter(Boolean))]
      : [];
    const dailyDate = typeof raw.dailyDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.dailyDate) ? raw.dailyDate : '';
    return {
      id: raw.id || HB.dom.uid('note'),
      title: typeof raw.title === 'string' ? raw.title : '',
      content: typeof raw.content === 'string' ? raw.content : '',
      pinned: !!raw.pinned,
      color: typeof raw.color === 'string' ? raw.color : '',
      boardId: typeof raw.boardId === 'string' ? raw.boardId : '',
      tags,
      dailyDate,
      createdAt: Number(raw.createdAt) || now,
      updatedAt: Number(raw.updatedAt) || Number(raw.createdAt) || now
    };
  }

  function normalizeProfile(prof) {
    const raw = prof && typeof prof === 'object' ? prof : {};
    return {
      ...raw,
      id: raw.id || HB.dom.uid('prof'),
      name: String(raw.name || '').trim() || 'Board',
      color: typeof raw.color === 'string' ? raw.color : '',
      emoji: typeof raw.emoji === 'string' ? raw.emoji : '',
      categories: Array.isArray(raw.categories) ? raw.categories : [],
      shortcuts: Array.isArray(raw.shortcuts) ? raw.shortcuts : [],
      collapsedSections: raw.collapsedSections && typeof raw.collapsedSections === 'object' && !Array.isArray(raw.collapsedSections)
        ? raw.collapsedSections
        : {}
    };
  }

  function normalizeUtilityTabOrder(order) {
    const valid = new Set(UTILITY_TABS);
    const seen = new Set();
    const result = [];
    if (Array.isArray(order)) {
      order.forEach(id => {
        if (valid.has(id) && !seen.has(id)) {
          seen.add(id);
          result.push(id);
        }
      });
    }
    UTILITY_TABS.forEach(id => {
      if (!seen.has(id)) result.push(id);
    });
    return result;
  }

  // Invariants the UI relies on, enforced for saved data and imported backups alike.
  function sanitize(state) {
    if (typeof state.settings.notes === 'string') {
      const legacy = state.settings.notes.trim();
      state.settings.notes = legacy
        ? [normalizeNote({ title: 'Scratchpad', content: state.settings.notes, pinned: true })]
        : [];
    }
    ['todos', 'pomoHistory', 'notes'].forEach(key => { if (!Array.isArray(state.settings[key])) state.settings[key] = []; });
    state.settings.todos = state.settings.todos.map(normalizeTodo);
    state.settings.notes = state.settings.notes.map(normalizeNote);
    if (!state.collapsedSections || typeof state.collapsedSections !== 'object' || Array.isArray(state.collapsedSections)) {
      state.collapsedSections = {};
    }
    state.profiles = (Array.isArray(state.profiles) && state.profiles.length ? state.profiles : defaultState().profiles)
      .map(normalizeProfile);
    if (!state.profiles.some(p => p.id === state.settings.activeProfileId)) {
      state.settings.activeProfileId = state.profiles[0].id;
    }
    if (state.settings.activeCategory !== HB.constants.ALL_CATEGORIES &&
        !state.categories.some(c => c.id === state.settings.activeCategory)) {
      state.settings.activeCategory = HB.constants.ALL_CATEGORIES;
    }
    if (typeof state.settings.activeNoteId !== 'string' ||
        (state.settings.activeNoteId && !state.settings.notes.some(n => n.id === state.settings.activeNoteId))) {
      state.settings.activeNoteId = '';
    }
    if (typeof state.settings.pomoSelectedTaskId !== 'string' ||
        (state.settings.pomoSelectedTaskId && !state.settings.todos.some(t => String(t.id) === String(state.settings.pomoSelectedTaskId)))) {
      state.settings.pomoSelectedTaskId = '';
    }
    if (!['write', 'split', 'preview'].includes(state.settings.notesMode)) state.settings.notesMode = 'split';
    if (typeof state.settings.notesSidebarOpen !== 'boolean') state.settings.notesSidebarOpen = true;
    if (!['updated', 'created', 'title'].includes(state.settings.notesSort)) state.settings.notesSort = 'updated';
    if (!['all', 'pinned', 'daily'].includes(state.settings.notesView)) state.settings.notesView = 'all';
    if (!['today', 'active', 'upcoming', 'all', 'calendar'].includes(state.settings.todoView)) state.settings.todoView = 'active';
    if (!['manual', 'priority', 'dueDate', 'created'].includes(state.settings.todoSort)) state.settings.todoSort = 'manual';
    if (!['board', 'notes', 'todos', 'pomodoro'].includes(state.settings.activeTab)) state.settings.activeTab = 'board';
    state.settings.utilityTabOrder = normalizeUtilityTabOrder(state.settings.utilityTabOrder);
    const rawDailyGoal = Number(state.settings.pomoDailyGoal);
    state.settings.pomoDailyGoal = Number.isFinite(rawDailyGoal) && rawDailyGoal >= 1 ? Math.min(20, Math.floor(rawDailyGoal)) : 4;
    if (state.settings.theme === 'forest') state.settings.theme = 'midnight';
  }

  function load() {
    const parsed = HB.storage.getJSON(STORAGE_KEY, null);
    return parsed && typeof parsed === 'object' ? normalize(parsed) : defaultState();
  }

  let state = load();

  /** Serializable form. Icons are stored in IndexedDB, not in localStorage or exports. */
  function serialize({ withIcons = false } = {}) {
    const stripIcons = list => withIcons ? list : list.map(({ iconData, ...rest }) => rest);
    const activeId = state.settings.activeProfileId;
    const profiles = (state.profiles || []).map(p => (
      p.id === activeId
        ? {
            ...p,
            categories: state.categories,
            shortcuts: stripIcons(state.shortcuts),
            collapsedSections: state.collapsedSections
          }
        : { ...p, shortcuts: stripIcons(p.shortcuts || []) }
    ));
    return {
      schema: SCHEMA_VERSION,
      ...state,
      shortcuts: stripIcons(state.shortcuts),
      profiles
    };
  }

  function save() {
    try {
      state.shortcuts.forEach(sc => { if (sc.iconData) HB.storage.icons.put(sc.id, sc.iconData); });
      (state.profiles || []).forEach(p => {
        (p.shortcuts || []).forEach(sc => { if (sc.iconData) HB.storage.icons.put(sc.id, sc.iconData); });
      });
      HB.storage.setJSON(STORAGE_KEY, serialize());
    } catch {
      HB.dom.toast('Storage warning: could not persist settings.');
    }
  }

  function notify(topics) {
    topics.forEach(topic => HB.events.emit('store:' + topic));
    HB.events.emit('store:changed', topics);
  }

  const store = {
    get state() { return state; },

    update(mutator, topics = []) {
      mutator(state);
      save();
      notify(topics);
    },

    save,

    on(topic, handler) { return HB.events.on('store:' + topic, handler); },

    replace(next) {
      state = normalize(next);
      save();
      notify(TOPICS);
      HB.events.emit('store:replaced');
      store.restoreIcons().then(() => HB.events.emit('icons:restored'));
    },

    /** Export format — all data & settings, omitting cached favicons (re-fetchable). */
    exportData() { return serialize({ withIcons: false }); },

    /** Fill in icon images from IndexedDB, and migrate legacy inline icons into it. */
    async restoreIcons() {
      await Promise.all(state.shortcuts.map(async sc => {
        if (!sc.iconData) sc.iconData = await HB.storage.icons.get(sc.id);
      }));
      state.shortcuts.forEach(sc => { if (sc.iconData) HB.storage.icons.put(sc.id, sc.iconData); });
    },

    /* ---- Profiles (multi-board) & active tab ---- */
    setActiveTab(tab) {
      const next = ['board', 'notes', 'todos', 'pomodoro'].includes(tab) ? tab : 'board';
      if (state.settings.activeTab === next) return;
      state.settings.activeTab = next;
      save();
      notify(['tab', 'profiles']);
    },

    setUtilityTabOrder(order) {
      const next = normalizeUtilityTabOrder(order);
      const prev = state.settings.utilityTabOrder || UTILITY_TABS;
      if (next.length === prev.length && next.every((id, i) => id === prev[i])) return;
      state.settings.utilityTabOrder = next;
      save();
      notify(['tab']);
    },

    switchProfile(targetId) {
      const currentId = state.settings.activeProfileId;
      const wasOnUtilityTab = state.settings.activeTab !== 'board';
      if (currentId === targetId) {
        if (wasOnUtilityTab) store.setActiveTab('board');
        return;
      }
      const currentProf = state.profiles.find(p => p.id === currentId);
      const targetProf = state.profiles.find(p => p.id === targetId);
      if (!targetProf) return;
      if (currentProf) {
        currentProf.categories = state.categories;
        currentProf.shortcuts = state.shortcuts;
        currentProf.collapsedSections = state.collapsedSections;
      }
      state.categories = targetProf.categories.length ? targetProf.categories : defaultState().categories;
      state.shortcuts = targetProf.shortcuts || [];
      state.collapsedSections = targetProf.collapsedSections || {};
      state.settings.activeProfileId = targetId;
      state.settings.activeCategory = HB.constants.ALL_CATEGORIES;
      state.settings.activeTab = 'board';
      save();
      notify(wasOnUtilityTab ? ['profiles', 'categories', 'shortcuts', 'filter', 'tab'] : ['profiles', 'categories', 'shortcuts', 'filter']);
      store.restoreIcons().then(() => HB.events.emit('icons:restored'));
    },

    addProfile(name, { color = '', emoji = '' } = {}) {
      const id = HB.dom.uid('prof');
      const defaults = defaultState();
      state.profiles.push({ id, name, color, emoji, categories: defaults.categories, shortcuts: [], collapsedSections: {} });
      save();
      notify(['profiles']);
      return id;
    },

    renameProfile(id, name) {
      const prof = state.profiles.find(p => p.id === id);
      if (!prof || !name) return;
      prof.name = name;
      save();
      notify(['profiles']);
    },

    deleteProfile(id) {
      if (state.profiles.length <= 1) return false;
      if (state.settings.activeProfileId === id) {
        const next = state.profiles.find(p => p.id !== id);
        if (next) store.switchProfile(next.id);
      }
      state.profiles = state.profiles.filter(p => p.id !== id);
      let touchedTodos = false;
      state.settings.todos.forEach(todo => {
        if (todo.boardId === id) {
          todo.boardId = '';
          touchedTodos = true;
        }
      });
      let touchedNotes = false;
      state.settings.notes.forEach(note => {
        if (note.boardId === id) {
          note.boardId = '';
          touchedNotes = true;
        }
      });
      save();
      const topics = ['profiles'];
      if (touchedTodos) topics.push('todos');
      if (touchedNotes) topics.push('notes');
      notify(topics);
      return true;
    },

    normalizeTodo,
    normalizeNote
  };

  HB.store = store;
})();
