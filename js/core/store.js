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
  const {
    STORAGE_KEY, SCHEMA_VERSION, APP_STORES, TOPICS, POMO_MODE, UTILITY_TABS,
    ALARM_TYPES, ALARM_REPEATS, ALARM_SOUNDS,
    THEMES, DENSITIES, CARD_STYLES, TODO_VIEWS, TODO_SORTS,
    NOTES_VIEWS, NOTES_SORTS, NOTE_MODES, TODO_RECURRENCE, SWATCHES
  } = HB.constants;

  const VALID_RECURRENCE = new Set(TODO_RECURRENCE.map(r => r.value).filter(Boolean));
  const VALID_TABS = ['board', ...UTILITY_TABS];
  const VALID_ALARM_TYPES = new Set(ALARM_TYPES);
  const VALID_ALARM_REPEATS = new Set(ALARM_REPEATS);
  const VALID_ALARM_SOUNDS = new Set(ALARM_SOUNDS.map(s => s.value));
  const TIME_HHMM_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
  const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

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
        density: 'cozy',
        cardStyle: 'detailed',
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
        alarms: [],
        alarmSoundEnabled: true,
        alarmSound: 'digital',
        alarmVolume: 75,
        alarmNotificationsEnabled: false,
        activeProfileId: 'prof-default'
      },
      widgets: [],
      collapsedSections: {},
      layoutSnapshots: { ungrouped: null, grouped: null },
      profiles: [
        {
          id: 'prof-default',
          name: 'Personal',
          theme: 'midnight',
          cardStyle: 'detailed',
          density: 'cozy',
          categories: [],
          shortcuts: [],
          widgets: [],
          collapsedSections: {},
          layoutSnapshots: { ungrouped: null, grouped: null }
        }
      ]
    };
  }

  /* ---- Migrations: structural one-time transforms for older schemas ---- */
  const LEGACY_SCHEMA = 4; // data saved before `schema` existed
  const MIGRATIONS = [
    {
      version: 5,
      run(state) {
        delete state.settings.workspaceOpen; // removed dead setting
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
      }
    },
    {
      version: 11,
      run(state) {
        if (!state.settings.cardStyle) state.settings.cardStyle = 'detailed';
      }
    },
    {
      version: 12,
      run(state) {
        const pat = state.settings.pattern;
        if (['nature', 'portal', 'wolverine'].includes(pat)) {
          state.settings.theme = pat;
        } else if (pat === 'studio' && state.settings.theme !== 'paper') {
          state.settings.theme = 'studio';
        }
        delete state.settings.pattern;
      }
    },
    {
      version: 13,
      run(state) {
        const { theme = 'midnight', cardStyle = 'detailed', density = 'cozy' } = state.settings || {};
        if (!Array.isArray(state.widgets)) state.widgets = [];
        if (Array.isArray(state.profiles)) {
          state.profiles.forEach(p => {
            if (!p.theme) p.theme = theme;
            if (!p.cardStyle) p.cardStyle = cardStyle;
            if (!p.density) p.density = density;
            if (!Array.isArray(p.widgets)) p.widgets = [];
          });
        }
      }
    },
    {
      version: 14,
      run(state) {
        const remap = t => (t === 'studio' || t === 'sakura' ? 'cloud' : t === 'nature' ? 'meadow' : t === 'oled' ? 'midnight' : t);
        if (state.settings && state.settings.theme) state.settings.theme = remap(state.settings.theme);
        if (Array.isArray(state.profiles)) {
          state.profiles.forEach(p => { if (p.theme) p.theme = remap(p.theme); });
        }
      }
    },
    {
      version: 15,
      run(state) {
        if (!state.layoutSnapshots || typeof state.layoutSnapshots !== 'object') {
          state.layoutSnapshots = { ungrouped: null, grouped: null };
        }
        if (Array.isArray(state.profiles)) {
          state.profiles.forEach(p => {
            if (!p.layoutSnapshots || typeof p.layoutSnapshots !== 'object') {
              p.layoutSnapshots = { ungrouped: null, grouped: null };
            }
          });
        }
      }
    }
  ];

  function normalizeTags(rawTags) {
    if (!Array.isArray(rawTags)) return [];
    return [...new Set(rawTags.map(t => String(t).toLowerCase().replace(/^#/, '').trim()).filter(Boolean))];
  }

  function normalizeIsoDate(raw) {
    return typeof raw === 'string' && ISO_DATE_RE.test(raw) ? raw : '';
  }

  function normalizeCategory(cat) {
    const raw = cat && typeof cat === 'object' ? cat : {};
    return {
      id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : HB.dom.uid('cat'),
      name: String(raw.name || '').trim() || 'Category',
      emoji: typeof raw.emoji === 'string' ? raw.emoji : '',
      color: typeof raw.color === 'string' && raw.color.trim() ? raw.color.trim() : SWATCHES[0],
      hidden: !!raw.hidden,
      isDefault: !!raw.isDefault
    };
  }

  function normalizeShortcut(sc, fallbackCategoryId = 'cat-general') {
    if (!sc || typeof sc !== 'object') return null;
    const url = HB.url.normalizeUrl(sc.url);
    if (!url) return null;
    const target = ['default', 'blank', 'self'].includes(sc.target) ? sc.target : 'default';
    const out = {
      id: typeof sc.id === 'string' && sc.id.trim() ? sc.id.trim() : HB.dom.uid('sc'),
      title: String(sc.title || '').trim() || url,
      url,
      desc: typeof sc.desc === 'string' ? sc.desc : '',
      categoryId: typeof sc.categoryId === 'string' && sc.categoryId.trim() ? sc.categoryId.trim() : fallbackCategoryId,
      color: typeof sc.color === 'string' && sc.color.trim() ? sc.color.trim() : SWATCHES[0],
      emoji: typeof sc.emoji === 'string' ? sc.emoji : '',
      iconData: typeof sc.iconData === 'string' && sc.iconData.startsWith('data:image/') ? sc.iconData : '',
      target,
      pinned: !!sc.pinned
    };
    if (sc.slot && typeof sc.slot === 'object' && Number.isInteger(sc.slot.col) && Number.isInteger(sc.slot.row) && sc.slot.col >= 0 && sc.slot.row >= 0) {
      out.slot = { col: sc.slot.col, row: sc.slot.row };
    }
    return out;
  }

  function normalizeTodo(todo) {
    const raw = todo && typeof todo === 'object' ? todo : {};
    const done = !!raw.done;
    const priority = [0, 1, 2, 3].includes(Number(raw.priority)) ? Number(raw.priority) : 0;
    const recurrence = VALID_RECURRENCE.has(raw.recurrence) ? raw.recurrence : '';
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
      dueDate: normalizeIsoDate(raw.dueDate),
      myDayDate: normalizeIsoDate(raw.myDayDate),
      recurrence,
      tags: normalizeTags(raw.tags),
      boardId: typeof raw.boardId === 'string' ? raw.boardId : '',
      pomoTarget: Math.max(0, Math.min(20, Math.floor(Number(raw.pomoTarget) || 0))),
      notes: typeof raw.notes === 'string' ? raw.notes : '',
      subtasks
    };
  }

  function normalizeNote(note) {
    const raw = note && typeof note === 'object' ? note : {};
    const now = Date.now();
    return {
      id: raw.id || HB.dom.uid('note'),
      title: typeof raw.title === 'string' ? raw.title : '',
      content: typeof raw.content === 'string' ? raw.content : '',
      pinned: !!raw.pinned,
      color: typeof raw.color === 'string' ? raw.color : '',
      boardId: typeof raw.boardId === 'string' ? raw.boardId : '',
      tags: normalizeTags(raw.tags),
      dailyDate: normalizeIsoDate(raw.dailyDate),
      createdAt: Number(raw.createdAt) || now,
      updatedAt: Number(raw.updatedAt) || Number(raw.createdAt) || now
    };
  }

  function normalizePomoItem(item) {
    const raw = item && typeof item === 'object' ? item : {};
    return {
      ...raw,
      id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : HB.dom.uid('pomo'),
      completedAt: Number(raw.completedAt) || 0,
      startedAt: Number(raw.startedAt) || 0,
      durationSeconds: Number(raw.durationSeconds) || 0,
      taskId: typeof raw.taskId === 'string' ? raw.taskId : '',
      taskTitle: typeof raw.taskTitle === 'string' ? raw.taskTitle : 'Unlinked focus session'
    };
  }

  function normalizeAlarm(alarm) {
    const raw = alarm && typeof alarm === 'object' ? alarm : {};
    const now = Date.now();
    const scheduleType = VALID_ALARM_TYPES.has(raw.scheduleType) ? raw.scheduleType : 'once';
    const repeat = VALID_ALARM_REPEATS.has(raw.repeat) ? raw.repeat : 'daily';
    const days = Array.isArray(raw.days)
      ? [...new Set(raw.days.map(Number).filter(d => Number.isInteger(d) && d >= 0 && d <= 6))].sort((a, b) => a - b)
      : [];
    const time = typeof raw.time === 'string' && TIME_HHMM_RE.test(raw.time) ? raw.time : '09:00';
    const toTs = v => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : null);

    return {
      id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : HB.dom.uid('alm'),
      label: String(raw.label || '').trim() || 'Alarm',
      enabled: raw.enabled !== false,
      scheduleType,
      time,
      date: normalizeIsoDate(raw.date),
      repeat,
      days,
      cron: typeof raw.cron === 'string' ? raw.cron.trim() : '',
      nextTriggerAt: toTs(raw.nextTriggerAt),
      snoozedUntil: toTs(raw.snoozedUntil),
      lastTriggeredAt: toTs(raw.lastTriggeredAt),
      missedAt: toTs(raw.missedAt),
      createdAt: Number(raw.createdAt) || now,
      updatedAt: Number(raw.updatedAt) || Number(raw.createdAt) || now
    };
  }

  function normalizeWidget(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const type = typeof raw.type === 'string' && raw.type.trim() ? raw.type.trim() : '';
    if (!type) return null;
    const maxCols = HB.constants.WIDGET_GRID_COLS || 12;
    const x = Number.isInteger(raw.x) && raw.x >= 0 ? Math.min(raw.x, maxCols - 1) : 0;
    const y = Number.isInteger(raw.y) && raw.y >= 0 ? raw.y : 0;
    const w = Number.isInteger(raw.w) && raw.w >= 1 ? Math.min(raw.w, maxCols) : 4;
    const h = Number.isInteger(raw.h) && raw.h >= 1 ? Math.min(raw.h, 12) : 3;
    const config = raw.config && typeof raw.config === 'object' && !Array.isArray(raw.config) ? { ...raw.config } : {};
    return {
      id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : HB.dom.uid('wg'),
      type,
      x: Math.min(x, Math.max(0, maxCols - w)),
      y,
      w,
      h,
      config
    };
  }

  function normalizeLayoutEntry(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const maxCols = HB.constants.WIDGET_GRID_COLS || 12;
    const widgets = {};
    if (raw.widgets && typeof raw.widgets === 'object' && !Array.isArray(raw.widgets)) {
      Object.entries(raw.widgets).forEach(([id, rect]) => {
        if (!id || !rect || typeof rect !== 'object') return;
        const w = Number.isInteger(rect.w) && rect.w >= 1 ? Math.min(rect.w, maxCols) : null;
        const h = Number.isInteger(rect.h) && rect.h >= 1 ? Math.min(rect.h, 12) : null;
        const x = Number.isInteger(rect.x) && rect.x >= 0 ? Math.min(rect.x, Math.max(0, maxCols - (w || 1))) : null;
        const y = Number.isInteger(rect.y) && rect.y >= 0 ? rect.y : null;
        if (x !== null && y !== null && w !== null && h !== null) {
          widgets[id] = { x, y, w, h };
        }
      });
    }
    const shortcuts = {};
    if (raw.shortcuts && typeof raw.shortcuts === 'object' && !Array.isArray(raw.shortcuts)) {
      Object.entries(raw.shortcuts).forEach(([id, slot]) => {
        if (!id || !slot || typeof slot !== 'object') return;
        if (Number.isInteger(slot.col) && slot.col >= 0 && Number.isInteger(slot.row) && slot.row >= 0) {
          shortcuts[id] = { col: slot.col, row: slot.row };
        }
      });
    }
    return { widgets, shortcuts, customized: Boolean(raw.customized) };
  }

  function normalizeLayoutSnapshots(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return { ungrouped: null, grouped: null };
    }
    return {
      ungrouped: normalizeLayoutEntry(raw.ungrouped),
      grouped: normalizeLayoutEntry(raw.grouped)
    };
  }

  function normalizeProfile(prof, fallbackAppearance = {}) {
    const raw = prof && typeof prof === 'object' ? prof : {};
    const categories = Array.isArray(raw.categories) ? raw.categories.map(normalizeCategory) : [];
    const fallbackCatId = (categories[0] && categories[0].id) || 'cat-general';
    const shortcuts = Array.isArray(raw.shortcuts)
      ? raw.shortcuts.map(sc => normalizeShortcut(sc, fallbackCatId)).filter(Boolean)
      : [];
    const widgets = Array.isArray(raw.widgets)
      ? raw.widgets.map(normalizeWidget).filter(Boolean)
      : [];
    const theme = THEMES.includes(raw.theme)
      ? raw.theme
      : (THEMES.includes(fallbackAppearance.theme) ? fallbackAppearance.theme : 'midnight');
    const cardStyle = CARD_STYLES.includes(raw.cardStyle)
      ? raw.cardStyle
      : (CARD_STYLES.includes(fallbackAppearance.cardStyle) ? fallbackAppearance.cardStyle : 'detailed');
    const density = DENSITIES.includes(raw.density)
      ? raw.density
      : (DENSITIES.includes(fallbackAppearance.density) ? fallbackAppearance.density : 'cozy');
    return {
      ...raw,
      id: raw.id || HB.dom.uid('prof'),
      name: String(raw.name || '').trim() || 'Board',
      color: typeof raw.color === 'string' ? raw.color : '',
      emoji: typeof raw.emoji === 'string' ? raw.emoji : '',
      theme,
      cardStyle,
      density,
      categories,
      shortcuts,
      widgets,
      collapsedSections: raw.collapsedSections && typeof raw.collapsedSections === 'object' && !Array.isArray(raw.collapsedSections)
        ? raw.collapsedSections
        : {},
      layoutSnapshots: normalizeLayoutSnapshots(raw.layoutSnapshots)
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

  /** Turn arbitrary parsed JSON (saved data or an imported backup) into a valid state. */
  function normalize(parsed) {
    const defaults = defaultState();
    const state = {
      categories: Array.isArray(parsed.categories) && parsed.categories.length ? parsed.categories : defaults.categories,
      shortcuts: Array.isArray(parsed.shortcuts) ? parsed.shortcuts : [],
      widgets: Array.isArray(parsed.widgets) ? parsed.widgets : [],
      settings: { ...defaults.settings, ...(parsed.settings || {}) },
      collapsedSections: parsed.collapsedSections || {},
      layoutSnapshots: normalizeLayoutSnapshots(parsed.layoutSnapshots),
      profiles: Array.isArray(parsed.profiles) && parsed.profiles.length ? parsed.profiles : defaults.profiles
    };
    const savedSchema = Number(parsed.schema) || LEGACY_SCHEMA;
    MIGRATIONS.filter(m => m.version > savedSchema).forEach(m => m.run(state));
    sanitize(state);
    return state;
  }

  // Invariants the UI relies on, enforced for saved data and imported backups alike.
  function sanitize(state) {
    const defaults = defaultState();
    state.categories = (Array.isArray(state.categories) && state.categories.length ? state.categories : defaults.categories)
      .map(normalizeCategory);
    const fallbackCatId = state.categories[0].id;
    state.shortcuts = (Array.isArray(state.shortcuts) ? state.shortcuts : [])
      .map(sc => normalizeShortcut(sc, fallbackCatId))
      .filter(Boolean);

    if (typeof state.settings.notes === 'string') {
      const legacy = state.settings.notes.trim();
      state.settings.notes = legacy
        ? [normalizeNote({ title: 'Scratchpad', content: state.settings.notes, pinned: true })]
        : [];
    }
    ['todos', 'pomoHistory', 'notes', 'alarms'].forEach(key => { if (!Array.isArray(state.settings[key])) state.settings[key] = []; });
    state.settings.todos = state.settings.todos.map(normalizeTodo);
    state.settings.notes = state.settings.notes.map(normalizeNote);
    state.settings.pomoHistory = state.settings.pomoHistory.map(normalizePomoItem);
    state.settings.alarms = state.settings.alarms.map(normalizeAlarm);
    if (typeof state.settings.alarmSoundEnabled !== 'boolean') state.settings.alarmSoundEnabled = true;
    if (!VALID_ALARM_SOUNDS.has(state.settings.alarmSound)) state.settings.alarmSound = 'digital';
    const rawAlarmVol = Number(state.settings.alarmVolume);
    state.settings.alarmVolume = Number.isFinite(rawAlarmVol) ? HB.dom.clamp(Math.round(rawAlarmVol), 0, 100) : 75;
    if (typeof state.settings.alarmNotificationsEnabled !== 'boolean') state.settings.alarmNotificationsEnabled = false;
    if (!state.collapsedSections || typeof state.collapsedSections !== 'object' || Array.isArray(state.collapsedSections)) {
      state.collapsedSections = {};
    }
    state.layoutSnapshots = normalizeLayoutSnapshots(state.layoutSnapshots);
    delete state.settings.pattern;
    if (!THEMES.includes(state.settings.theme)) state.settings.theme = 'midnight';
    if (!DENSITIES.includes(state.settings.density)) state.settings.density = 'cozy';
    if (!CARD_STYLES.includes(state.settings.cardStyle)) state.settings.cardStyle = 'detailed';

    state.widgets = Array.isArray(state.widgets) ? state.widgets.map(normalizeWidget).filter(Boolean) : [];
    const fallbackAppearance = {
      theme: state.settings.theme,
      cardStyle: state.settings.cardStyle,
      density: state.settings.density
    };
    state.profiles = (Array.isArray(state.profiles) && state.profiles.length ? state.profiles : defaults.profiles)
      .map(p => normalizeProfile(p, fallbackAppearance));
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
    if (!NOTE_MODES.includes(state.settings.notesMode)) state.settings.notesMode = 'split';
    if (typeof state.settings.notesSidebarOpen !== 'boolean') state.settings.notesSidebarOpen = true;
    if (!NOTES_SORTS.includes(state.settings.notesSort)) state.settings.notesSort = 'updated';
    if (!NOTES_VIEWS.includes(state.settings.notesView)) state.settings.notesView = 'all';
    if (!TODO_VIEWS.includes(state.settings.todoView)) state.settings.todoView = 'active';
    if (!TODO_SORTS.includes(state.settings.todoSort)) state.settings.todoSort = 'manual';
    if (typeof state.settings.todoCompletedOpen !== 'boolean') state.settings.todoCompletedOpen = false;
    if (!VALID_TABS.includes(state.settings.activeTab)) state.settings.activeTab = 'board';
    state.settings.utilityTabOrder = normalizeUtilityTabOrder(state.settings.utilityTabOrder);
    const rawDailyGoal = Number(state.settings.pomoDailyGoal);
    state.settings.pomoDailyGoal = Number.isFinite(rawDailyGoal) && rawDailyGoal >= 1 ? Math.min(20, Math.floor(rawDailyGoal)) : 4;
  }

  function loadFromLocalStorage() {
    const parsed = HB.storage.getJSON(STORAGE_KEY, null);
    return parsed && typeof parsed === 'object' ? normalize(parsed) : defaultState();
  }

  let state = defaultState();
  let useIndexedDb = false;
  let lastSnapshot = null;
  let writeQueue = Promise.resolve();

  function ensureSnapshot() {
    if (useIndexedDb && !lastSnapshot) {
      lastSnapshot = buildSnapshot(toDbRecords());
    }
  }

  function scheduleSnapshot() {
    if (!useIndexedDb || lastSnapshot) return;
    const run = () => { ensureSnapshot(); };
    if (typeof window.requestIdleCallback === 'function') {
      window.requestIdleCallback(run, { timeout: 2000 });
    } else {
      setTimeout(run, 300);
    }
  }

  function recordKey(storeName, record) {
    if (storeName === 'meta') return { raw: record.key, str: String(record.key) };
    if (storeName === 'categories' || storeName === 'shortcuts') {
      const raw = [record.profileId, record.id];
      return { raw, str: JSON.stringify(raw) };
    }
    return { raw: record.id, str: String(record.id) };
  }

  /** Project the in-memory state into normalized per-store IndexedDB records. */
  function toDbRecords() {
    const snap = serialize({ withIcons: false });
    const { notes = [], todos = [], pomoHistory = [], alarms = [], ...scalarSettings } = snap.settings;
    const profiles = [];
    const categories = [];
    const shortcuts = [];

    (snap.profiles || []).forEach((prof, pOrder) => {
      profiles.push({
        id: prof.id,
        name: prof.name,
        color: prof.color || '',
        emoji: prof.emoji || '',
        theme: prof.theme || 'midnight',
        cardStyle: prof.cardStyle || 'detailed',
        density: prof.density || 'cozy',
        widgets: Array.isArray(prof.widgets) ? prof.widgets : [],
        collapsedSections: prof.collapsedSections || {},
        layoutSnapshots: normalizeLayoutSnapshots(prof.layoutSnapshots),
        order: pOrder
      });
      (prof.categories || []).forEach((cat, cOrder) => {
        categories.push({ ...cat, profileId: prof.id, order: cOrder });
      });
      (prof.shortcuts || []).forEach((sc, sOrder) => {
        shortcuts.push({ ...sc, profileId: prof.id, order: sOrder });
      });
    });

    return {
      meta: [
        { key: 'schema', value: SCHEMA_VERSION },
        { key: 'settings', value: scalarSettings }
      ],
      profiles,
      categories,
      shortcuts,
      notes: notes.map((n, order) => ({ ...n, order })),
      todos: todos.map((t, order) => ({ ...t, order })),
      pomoHistory: pomoHistory.map((h, order) => ({ ...h, order })),
      alarms: alarms.map((a, order) => ({ ...a, order }))
    };
  }

  function stripOrder({ order, profileId, ...rest }) {
    return rest;
  }

  function byOrder(a, b) {
    return (Number(a.order) || 0) - (Number(b.order) || 0);
  }

  /** Reconstruct state from normalized IndexedDB object stores. */
  function fromDbRecords(rows) {
    const metaMap = new Map((rows.meta || []).map(m => [m.key, m.value]));
    const savedSchema = Number(metaMap.get('schema')) || SCHEMA_VERSION;
    const scalarSettings = metaMap.get('settings') || {};

    const catsByProfile = new Map();
    [...(rows.categories || [])].sort(byOrder).forEach(cat => {
      if (!catsByProfile.has(cat.profileId)) catsByProfile.set(cat.profileId, []);
      catsByProfile.get(cat.profileId).push(stripOrder(cat));
    });

    const scByProfile = new Map();
    [...(rows.shortcuts || [])].sort(byOrder).forEach(sc => {
      if (!scByProfile.has(sc.profileId)) scByProfile.set(sc.profileId, []);
      scByProfile.get(sc.profileId).push(stripOrder(sc));
    });

    const profiles = [...(rows.profiles || [])].sort(byOrder).map(p => ({
      id: p.id,
      name: p.name,
      color: p.color || '',
      emoji: p.emoji || '',
      theme: p.theme,
      cardStyle: p.cardStyle,
      density: p.density,
      widgets: Array.isArray(p.widgets) ? p.widgets : [],
      collapsedSections: p.collapsedSections || {},
      layoutSnapshots: normalizeLayoutSnapshots(p.layoutSnapshots),
      categories: catsByProfile.get(p.id) || [],
      shortcuts: scByProfile.get(p.id) || []
    }));

    const activeProf = profiles.find(p => p.id === scalarSettings.activeProfileId) || profiles[0];
    const parsed = {
      schema: savedSchema,
      categories: activeProf ? activeProf.categories : [],
      shortcuts: activeProf ? activeProf.shortcuts : [],
      widgets: activeProf ? activeProf.widgets : [],
      collapsedSections: activeProf ? activeProf.collapsedSections : {},
      layoutSnapshots: activeProf ? normalizeLayoutSnapshots(activeProf.layoutSnapshots) : { ungrouped: null, grouped: null },
      profiles,
      settings: {
        ...scalarSettings,
        ...(activeProf && activeProf.theme ? { theme: activeProf.theme } : {}),
        ...(activeProf && activeProf.cardStyle ? { cardStyle: activeProf.cardStyle } : {}),
        ...(activeProf && activeProf.density ? { density: activeProf.density } : {}),
        notes: [...(rows.notes || [])].sort(byOrder).map(stripOrder),
        todos: [...(rows.todos || [])].sort(byOrder).map(stripOrder),
        pomoHistory: [...(rows.pomoHistory || [])].sort(byOrder).map(stripOrder),
        alarms: [...(rows.alarms || [])].sort(byOrder).map(stripOrder)
      }
    };

    return { state: normalize(parsed), needsSave: savedSchema < SCHEMA_VERSION };
  }

  function buildSnapshot(recordsByStore) {
    const snap = {};
    APP_STORES.forEach(name => {
      const map = new Map();
      (recordsByStore[name] || []).forEach(record => {
        const { raw, str } = recordKey(name, record);
        map.set(str, { raw, json: JSON.stringify(record) });
      });
      snap[name] = map;
    });
    return snap;
  }

  function diffRecords(prevSnap, nextRecords) {
    const ops = {};
    let hasOps = false;
    APP_STORES.forEach(name => {
      const prevMap = prevSnap ? prevSnap[name] : new Map();
      const puts = [];
      const deletes = [];
      const seen = new Set();

      (nextRecords[name] || []).forEach(record => {
        const { str } = recordKey(name, record);
        seen.add(str);
        const json = JSON.stringify(record);
        const prev = prevMap.get(str);
        if (!prev || prev.json !== json) puts.push(record);
      });

      prevMap.forEach((entry, str) => {
        if (!seen.has(str)) deletes.push(entry.raw);
      });

      if (puts.length || deletes.length) {
        ops[name] = { puts, deletes };
        hasOps = true;
      }
    });
    return hasOps ? ops : null;
  }

  function enqueueDbWrite(fn) {
    writeQueue = writeQueue.then(fn).catch(err => {
      console.error('[store] IndexedDB write failed', err);
      HB.dom.toast('Storage warning: could not persist settings.');
    });
    return writeQueue;
  }

  /** Serializable form. Icons are stored in IndexedDB, not in exports. */
  function serialize({ withIcons = false } = {}) {
    const stripIcons = list => withIcons ? list : list.map(({ iconData, ...rest }) => rest);
    const activeId = state.settings.activeProfileId;
    const profiles = (state.profiles || []).map(p => (
      p.id === activeId
        ? {
            ...p,
            theme: state.settings.theme,
            cardStyle: state.settings.cardStyle,
            density: state.settings.density,
            categories: state.categories,
            shortcuts: stripIcons(state.shortcuts),
            widgets: state.widgets || [],
            collapsedSections: state.collapsedSections,
            layoutSnapshots: normalizeLayoutSnapshots(state.layoutSnapshots)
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

  function allShortcutIds() {
    const ids = new Set();
    state.shortcuts.forEach(sc => ids.add(sc.id));
    (state.profiles || []).forEach(p => {
      (p.shortcuts || []).forEach(sc => ids.add(sc.id));
    });
    return ids;
  }

  function persistInlineIcons() {
    state.shortcuts.forEach(sc => { if (sc.iconData) HB.storage.icons.put(sc.id, sc.iconData); });
    (state.profiles || []).forEach(p => {
      (p.shortcuts || []).forEach(sc => { if (sc.iconData) HB.storage.icons.put(sc.id, sc.iconData); });
    });
  }

  function save() {
    if (useIndexedDb) {
      const nextRecords = toDbRecords();
      const ops = diffRecords(lastSnapshot, nextRecords);
      lastSnapshot = buildSnapshot(nextRecords);
      if (!ops) return;
      enqueueDbWrite(async () => {
        const ok = await HB.storage.db.applyChanges(ops);
        if (!ok) throw new Error('applyChanges returned false');
      });
      return;
    }
    try {
      HB.storage.setJSON(STORAGE_KEY, serialize());
    } catch (err) {
      console.error('[store] save failed', err);
      HB.dom.toast('Storage warning: could not persist settings.');
    }
  }

  async function init() {
    const rows = await HB.storage.db.readAll();
    if (!rows) {
      useIndexedDb = false;
      state = loadFromLocalStorage();
      return;
    }
    useIndexedDb = true;
    const hasSchema = (rows.meta || []).some(m => m.key === 'schema');
    if (hasSchema) {
      const loaded = fromDbRecords(rows);
      state = loaded.state;
      if (loaded.needsSave) {
        lastSnapshot = buildSnapshot(toDbRecords());
        save();
      } else {
        scheduleSnapshot();
      }
      return;
    }
    // First run on IndexedDB: migrate any existing localStorage data, or seed defaults.
    state = loadFromLocalStorage();
    const initialRecords = toDbRecords();
    const ok = await HB.storage.db.replaceAll(initialRecords);
    if (!ok) {
      useIndexedDb = false;
      return;
    }
    lastSnapshot = buildSnapshot(initialRecords);
  }

  function notify(topics) {
    topics.forEach(topic => HB.events.emit('store:' + topic));
    HB.events.emit('store:changed', topics);
  }

  function applyProfileSwitch(targetId) {
    const currentId = state.settings.activeProfileId;
    const currentProf = state.profiles.find(p => p.id === currentId);
    const targetProf = state.profiles.find(p => p.id === targetId);
    if (!targetProf) return false;
    if (currentProf) {
      currentProf.categories = state.categories;
      currentProf.shortcuts = state.shortcuts;
      currentProf.widgets = state.widgets || [];
      currentProf.collapsedSections = state.collapsedSections;
      currentProf.layoutSnapshots = normalizeLayoutSnapshots(state.layoutSnapshots);
      currentProf.theme = state.settings.theme;
      currentProf.cardStyle = state.settings.cardStyle;
      currentProf.density = state.settings.density;
    }
    state.categories = targetProf.categories.length ? targetProf.categories : defaultState().categories;
    state.shortcuts = targetProf.shortcuts || [];
    state.widgets = Array.isArray(targetProf.widgets) ? targetProf.widgets : [];
    state.collapsedSections = targetProf.collapsedSections || {};
    state.layoutSnapshots = normalizeLayoutSnapshots(targetProf.layoutSnapshots);
    state.settings.theme = THEMES.includes(targetProf.theme) ? targetProf.theme : state.settings.theme;
    state.settings.cardStyle = CARD_STYLES.includes(targetProf.cardStyle) ? targetProf.cardStyle : state.settings.cardStyle;
    state.settings.density = DENSITIES.includes(targetProf.density) ? targetProf.density : state.settings.density;
    state.settings.activeProfileId = targetId;
    state.settings.activeCategory = HB.constants.ALL_CATEGORIES;
    state.settings.activeTab = 'board';
    return true;
  }

  const store = {
    get state() { return state; },
    get storageMode() { return useIndexedDb ? 'indexeddb' : 'localStorage'; },

    init,

    flush() { return writeQueue; },

    update(mutator, topics = []) {
      ensureSnapshot();
      mutator(state);
      save();
      notify(topics);
    },

    save,

    saveIcon(id, data) {
      if (id && data) return HB.storage.icons.put(id, data);
      return Promise.resolve();
    },

    deleteIcon(id) {
      if (id) return HB.storage.icons.delete(id);
      return Promise.resolve();
    },

    pruneIcons() {
      return HB.storage.icons.prune(allShortcutIds());
    },

    on(topic, handler) { return HB.events.on('store:' + topic, handler); },

    replace(next) {
      state = normalize(next);
      persistInlineIcons();
      if (useIndexedDb) {
        const records = toDbRecords();
        lastSnapshot = buildSnapshot(records);
        enqueueDbWrite(async () => {
          const ok = await HB.storage.db.replaceAll(records);
          if (!ok) throw new Error('replaceAll returned false');
        });
      } else {
        save();
      }
      store.pruneIcons();
      notify(TOPICS);
      HB.events.emit('store:replaced');
      store.restoreIcons()
        .then(updatedIds => HB.events.emit('icons:restored', updatedIds))
        .catch(err => console.error('[store] icon restore failed', err));
    },

    /** Export format — all data & settings, omitting cached favicons (re-fetchable). */
    exportData() { return serialize({ withIcons: false }); },

    /** Fill in icon images from IndexedDB in a single batched transaction, and migrate legacy inline icons. */
    async restoreIcons() {
      const missingIds = [];
      const toPersist = [];
      state.shortcuts.forEach(sc => {
        if (!sc.iconData) missingIds.push(sc.id);
        else toPersist.push({ id: sc.id, data: sc.iconData });
      });

      const updatedIds = [];
      if (missingIds.length) {
        const iconMap = await HB.storage.icons.getMany(missingIds);
        state.shortcuts.forEach(sc => {
          if (!sc.iconData && iconMap.has(sc.id)) {
            sc.iconData = iconMap.get(sc.id);
            updatedIds.push(sc.id);
          }
        });
      }
      if (toPersist.length) {
        await HB.storage.icons.putMany(toPersist);
      }
      return updatedIds;
    },

    /* ---- Profiles (multi-board) & active tab ---- */
    setActiveTab(tab) {
      const next = VALID_TABS.includes(tab) ? tab : 'board';
      if (state.settings.activeTab === next) return;
      ensureSnapshot();
      state.settings.activeTab = next;
      save();
      notify(['tab', 'profiles']);
    },

    setUtilityTabOrder(order) {
      const next = normalizeUtilityTabOrder(order);
      const prev = state.settings.utilityTabOrder || UTILITY_TABS;
      if (next.length === prev.length && next.every((id, i) => id === prev[i])) return;
      ensureSnapshot();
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
      ensureSnapshot();
      if (!applyProfileSwitch(targetId)) return;
      save();
      notify(wasOnUtilityTab
        ? ['profiles', 'categories', 'shortcuts', 'widgets', 'appearance', 'filter', 'tab']
        : ['profiles', 'categories', 'shortcuts', 'widgets', 'appearance', 'filter']);
      store.restoreIcons()
        .then(updatedIds => HB.events.emit('icons:restored', updatedIds))
        .catch(err => console.error('[store] icon restore failed', err));
    },

    addProfile(name, { color = '', emoji = '' } = {}) {
      ensureSnapshot();
      const id = HB.dom.uid('prof');
      const defaults = defaultState();
      state.profiles.push({
        id,
        name,
        color,
        emoji,
        theme: state.settings.theme,
        cardStyle: state.settings.cardStyle,
        density: state.settings.density,
        categories: defaults.categories,
        shortcuts: [],
        widgets: [],
        collapsedSections: {},
        layoutSnapshots: { ungrouped: null, grouped: null }
      });
      save();
      notify(['profiles']);
      return id;
    },

    applyAppearanceToAllBoards() {
      ensureSnapshot();
      const { theme, cardStyle, density } = state.settings;
      state.profiles.forEach(p => {
        p.theme = theme;
        p.cardStyle = cardStyle;
        p.density = density;
      });
      save();
      notify(['appearance', 'profiles']);
    },

    renameProfile(id, name) {
      const prof = state.profiles.find(p => p.id === id);
      if (!prof || !name) return;
      ensureSnapshot();
      prof.name = name;
      save();
      notify(['profiles']);
    },

    deleteProfile(id) {
      if (state.profiles.length <= 1) return false;
      const wasActive = state.settings.activeProfileId === id;
      const wasOnUtilityTab = state.settings.activeTab !== 'board';
      ensureSnapshot();
      if (wasActive) {
        const next = state.profiles.find(p => p.id !== id);
        if (!next || !applyProfileSwitch(next.id)) return false;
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
      store.pruneIcons();
      const topics = wasActive
        ? (wasOnUtilityTab
            ? ['profiles', 'categories', 'shortcuts', 'widgets', 'appearance', 'filter', 'tab']
            : ['profiles', 'categories', 'shortcuts', 'widgets', 'appearance', 'filter'])
        : ['profiles'];
      if (touchedTodos) topics.push('todos');
      if (touchedNotes) topics.push('notes');
      notify(topics);
      if (wasActive) {
        store.restoreIcons()
          .then(updatedIds => HB.events.emit('icons:restored', updatedIds))
          .catch(err => console.error('[store] icon restore failed', err));
      }
      return true;
    },

    normalizeCategory,
    normalizeShortcut,
    normalizeWidget,
    normalizeProfile,
    normalizeTodo,
    normalizeNote,
    normalizeAlarm,
    sanitize
  };

  HB.store = store;
})();
