/*
 * constants.js — every magic string/number lives here.
 *
 * All scripts are classic (non-module) scripts so the page works from file://.
 * They share one namespace: window.HB.
 */
(function () {
  const HB = (window.HB = window.HB || {});

  HB.constants = {
    STORAGE_KEY: 'offline_speed_dial_v4',        // unchanged so existing data keeps loading
    SCHEMA_VERSION: 6,
    ICON_DB_NAME: 'offline_speed_dial_icons',
    ICON_STORE: 'icons',
    ICON_BACKOFF_KEY: 'offline_speed_dial_icon_backoff_v1',

    // Change-notification topics emitted by the store (see store.js).
    TOPICS: ['categories', 'shortcuts', 'filter', 'prefs', 'appearance', 'todos', 'notes', 'profiles'],

    SEARCH_BANGS: {
      g: { name: 'Google', url: 'https://www.google.com/search?q=' },
      ddg: { name: 'DuckDuckGo', url: 'https://duckduckgo.com/?q=' },
      gh: { name: 'GitHub', url: 'https://github.com/search?q=' },
      mdn: { name: 'MDN', url: 'https://developer.mozilla.org/en-US/search?q=' },
      yt: { name: 'YouTube', url: 'https://www.youtube.com/results?search_query=' }
    },

    SWATCHES: ['#38bdf8', '#818cf8', '#a78bfa', '#f472b6', '#fb7185', '#fb923c', '#facc15', '#34d399', '#2dd4bf', '#94a3b8'],
    EMOJIS: ['🚀', '💻', '🛠️', '📦', '☁️', '📚', '🔒', '📊', '🌐', '⚡', '🤖', '📁'],

    ALL_CATEGORIES: 'all',
    NEW_CATEGORY_OPTION: '__new__',

    POMO_MODE: { FOCUS: 'Focus', BREAK: 'Break', LONG_BREAK: 'Long Break' },
    POMO_HISTORY_LIMIT: 500
  };
})();
