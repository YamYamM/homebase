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
  const { STORAGE_KEY, SCHEMA_VERSION, TOPICS, POMO_MODE } = HB.constants;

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
        notes: '',
        todos: [],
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

  // Invariants the UI relies on, enforced for saved data and imported backups alike.
  function sanitize(state) {
    ['todos', 'pomoHistory'].forEach(key => { if (!Array.isArray(state.settings[key])) state.settings[key] = []; });
    // Todos from very old versions had no id; the Pomodoro task picker needs one.
    state.settings.todos.forEach(todo => { if (!todo.id) todo.id = HB.dom.uid('todo'); });
  }

  function load() {
    const parsed = HB.storage.getJSON(STORAGE_KEY, null);
    return parsed && typeof parsed === 'object' ? normalize(parsed) : defaultState();
  }

  let state = load();

  /** Serializable form. Icons are stored in IndexedDB, not in localStorage. */
  function serialize({ withIcons = false } = {}) {
    const stripIcons = list => withIcons ? list : list.map(({ iconData, ...rest }) => rest);
    return {
      schema: SCHEMA_VERSION,
      ...state,
      shortcuts: stripIcons(state.shortcuts),
      profiles: (state.profiles || []).map(p => ({ ...p, shortcuts: stripIcons(p.shortcuts || []) }))
    };
  }

  function save() {
    try {
      state.shortcuts.forEach(sc => { if (sc.iconData) HB.storage.icons.put(sc.id, sc.iconData); });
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
    },

    /** Export format (includes icons so a backup is self-contained). */
    exportData() { return serialize({ withIcons: true }); },

    /** Fill in icon images from IndexedDB, and migrate legacy inline icons into it. */
    async restoreIcons() {
      await Promise.all(state.shortcuts.map(async sc => {
        if (!sc.iconData) sc.iconData = await HB.storage.icons.get(sc.id);
      }));
      state.shortcuts.forEach(sc => { if (sc.iconData) HB.storage.icons.put(sc.id, sc.iconData); });
    },

    /* ---- Profiles (multi-board) ---- */
    switchProfile(targetId) {
      const currentId = state.settings.activeProfileId;
      if (currentId === targetId) return;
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
      save();
      notify(['profiles', 'categories', 'shortcuts', 'filter']);
      store.restoreIcons().then(() => HB.events.emit('icons:restored'));
    },

    addProfile(name) {
      const id = HB.dom.uid('prof');
      const defaults = defaultState();
      state.profiles.push({ id, name, categories: defaults.categories, shortcuts: [], collapsedSections: {} });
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
      save();
      notify(['profiles']);
      return true;
    }
  };

  HB.store = store;
})();
