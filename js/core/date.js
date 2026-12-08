/* date.js — shared local date & duration formatting helpers. */
(function () {
  const HB = (window.HB = window.HB || {});

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function localDateKey(date = new Date()) {
    const d = date instanceof Date ? date : new Date(date);
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  }

  function todayISO(now = new Date()) {
    return localDateKey(now);
  }

  function formatISODate(date) {
    return localDateKey(date);
  }

  function parseISODate(iso) {
    if (!iso || typeof iso !== 'string') return null;
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
    if (!m) return null;
    const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
    const dt = new Date(y, mo - 1, d);
    if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return null;
    return dt;
  }

  function formatDuration(totalMinutes) {
    const mins = Math.max(0, Math.round(Number(totalMinutes) || 0));
    if (mins < 60) return `${mins}m`;
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return m ? `${h}h ${m}m` : `${h}h`;
  }

  HB.date = { pad2, localDateKey, todayISO, formatISODate, parseISODate, formatDuration };
})();
