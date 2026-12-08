/* events.js — tiny publish/subscribe bus used to decouple features. */
(function () {
  const HB = (window.HB = window.HB || {});
  const listeners = new Map();

  HB.events = {
    /** Subscribe to a topic. Returns an unsubscribe function. */
    on(topic, handler) {
      if (!listeners.has(topic)) listeners.set(topic, new Set());
      const bucket = listeners.get(topic);
      bucket.add(handler);
      return () => {
        bucket.delete(handler);
        if (bucket.size === 0) listeners.delete(topic);
      };
    },

    emit(topic, payload) {
      const bucket = listeners.get(topic);
      if (!bucket || bucket.size === 0) return;
      [...bucket].forEach(handler => {
        try { handler(payload); } catch (err) { console.error(`[events] handler for "${topic}" failed`, err); }
      });
    }
  };
})();
