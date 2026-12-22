/*
 * constants.js — every magic string/number lives here.
 *
 * All scripts are classic (non-module) scripts so the page works from file://.
 * They share one namespace: window.HB.
 */
(function () {
  const HB = (window.HB = window.HB || {});

  HB.constants = {
    STORAGE_KEY: 'offline_speed_dial_v4',        // legacy localStorage key (auto-migrated to IndexedDB)
    SCHEMA_VERSION: 15,
    APP_DB_NAME: 'homebase_db',
    APP_DB_VERSION: 2,
    APP_STORES: ['meta', 'profiles', 'categories', 'shortcuts', 'notes', 'todos', 'pomoHistory', 'alarms'],
    ICON_DB_NAME: 'offline_speed_dial_icons',
    ICON_STORE: 'icons',
    ICON_BACKOFF_KEY: 'offline_speed_dial_icon_backoff_v1',
    APPEARANCE_CACHE_KEY: 'homebase_appearance_v1',

    // Change-notification topics emitted by the store (see store.js).
    TOPICS: ['categories', 'shortcuts', 'widgets', 'filter', 'prefs', 'appearance', 'todos', 'notes', 'pomo', 'alarms', 'profiles', 'tab'],
    WIDGET_GRID_COLS: 12,
    WIDGET_ROW_HEIGHT: 84,
    WIDGET_GAP: 12,

    SEARCH_BANGS: {
      g: { name: 'Google', url: 'https://www.google.com/search?q=' },
      ddg: { name: 'DuckDuckGo', url: 'https://duckduckgo.com/?q=' },
      gh: { name: 'GitHub', url: 'https://github.com/search?q=' },
      mdn: { name: 'MDN', url: 'https://developer.mozilla.org/en-US/search?q=' },
      yt: { name: 'YouTube', url: 'https://www.youtube.com/results?search_query=' }
    },

    SWATCHES: [
      '#38bdf8', '#3b82f6', '#6366f1', '#818cf8', '#a78bfa',
      '#c084fc', '#e879f9', '#f472b6', '#fb7185', '#ef4444',
      '#f97316', '#fb923c', '#f59e0b', '#facc15', '#84cc16',
      '#22c55e', '#34d399', '#14b8a6', '#06b6d4', '#94a3b8'
    ],
    EMOJIS: [
      '🚀', '💻', '🖥️', '⌨️', '🛠️', '⚙️', '🔧', '🔩',
      '🔌', '💾', '💿', '📡', '🛰️', '🤖', '🧠', '🧪',
      '☁️', '🌐', '🔗', '🔒', '🔓', '🔑', '🛡️', '🔥',
      '⚡', '📶', '🗄️', '📦', '🐳', '🐙', '🦊', '🐧',
      '📁', '📂', '📄', '📝', '📋', '📌', '📎', '🔖',
      '📚', '📖', '📰', '📊', '📈', '📉', '💼', '🏢',
      '📅', '⏰', '⏱️', '⏳', '✅', '☑️', '🎯', '🏆',
      '🥇', '💡', '🔍', '🔔', '📣', '🚩', '🏷️', '✨',
      '🎨', '🎭', '🎬', '🎥', '📸', '🎵', '🎧', '🎙️',
      '📻', '📺', '🎮', '🕹️', '💬', '📧', '✉️', '📱',
      '🏠', '🛋️', '🛒', '🛍️', '💳', '💰', '💵', '🏦',
      '🚗', '✈️', '🗺️', '🧭', '☕', '🍕', '🌿', '❤️'
    ],

    ALL_CATEGORIES: 'all',
    NEW_CATEGORY_OPTION: '__new__',

    POMO_MODE: { FOCUS: 'Focus', BREAK: 'Break', LONG_BREAK: 'Long Break' },
    POMO_HISTORY_LIMIT: 500,
    UTILITY_TABS: ['notes', 'todos', 'pomodoro', 'alarms'],
    ALARM_TYPES: ['once', 'recurring', 'cron'],
    ALARM_REPEATS: ['daily', 'weekdays', 'weekends', 'custom'],
    ALARM_SOUNDS: [
      { value: 'digital', label: 'Digital pulse' },
      { value: 'triad', label: 'Triad chime' },
      { value: 'soft-bell', label: 'Soft bell' },
      { value: 'double-bell', label: 'Double bell' },
      { value: 'ascending', label: 'Ascending notes' },
      { value: 'low-chime', label: 'Low chime' }
    ],
    ALARM_GRACE_MS: 2 * 60 * 1000,
    THEMES: ['meadow', 'cloud', 'paper', 'portal', 'wolverine', 'midnight', 'nord'],
    DENSITIES: ['cozy', 'compact', 'spacious'],
    CARD_STYLES: ['detailed', 'icons'],
    TODO_VIEWS: ['today', 'active', 'upcoming', 'all', 'calendar'],
    TODO_SORTS: ['manual', 'priority', 'dueDate', 'created'],
    NOTES_VIEWS: ['all', 'pinned', 'daily'],
    NOTES_SORTS: ['updated', 'created', 'title'],

    TODO_PRIORITIES: {
      1: { value: 1, label: 'P1 · High', short: 'P1', cls: 'p1' },
      2: { value: 2, label: 'P2 · Medium', short: 'P2', cls: 'p2' },
      3: { value: 3, label: 'P3 · Low', short: 'P3', cls: 'p3' },
      0: { value: 0, label: 'None', short: '', cls: '' }
    },
    TODO_RECURRENCE: [
      { value: '', label: 'No repeat' },
      { value: 'daily', label: 'Daily' },
      { value: 'weekdays', label: 'Weekdays' },
      { value: 'weekly', label: 'Weekly' },
      { value: 'monthly', label: 'Monthly' }
    ],

    NOTE_MODES: ['write', 'split', 'preview'],
    NOTE_COLORS: ['', '#38bdf8', '#a78bfa', '#34d399', '#fbbf24', '#fb7185', '#fb923c']
  };
})();
