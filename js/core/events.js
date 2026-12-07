/* events.js — tiny publish/subscribe bus used to decouple features. */
(function () {
  const HB = (window.HB = window.HB || {});
  const listeners = new Map();

  HB.events = {
    /** Subscribe to a topic. Returns an unsubscribe function. */
    on(topic, handler) {
      if (!listeners.has(topic)) listeners.set(topic, new Set());
      listeners.get(topic).add(handler);
      return () => listeners.get(topic).delete(handler);
    },

    emit(topic, payload) {
      (listeners.get(topic) || []).forEach(handler => {
        try { handler(payload); } catch (err) { console.error(`[events] handler for "${topic}" failed`, err); }
      });
    }
  };
})();
