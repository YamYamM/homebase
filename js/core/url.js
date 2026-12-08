/* url.js — URL parsing, normalization, and safety helpers. */
(function () {
  const HB = (window.HB = window.HB || {});
  const ALLOWED_SCHEMES = new Set(['http:', 'https:', 'mailto:', 'tel:']);

  function isSafeUrl(raw) {
    const trimmed = String(raw || '').trim();
    if (!trimmed) return false;
    if (!/^[a-zA-Z][a-zA-Z\d+\-.]*:/.test(trimmed)) return false;
    try {
      const parsed = new URL(trimmed);
      return ALLOWED_SCHEMES.has(parsed.protocol.toLowerCase());
    } catch {
      return false;
    }
  }

  function normalizeUrl(raw) {
    const trimmed = String(raw || '').trim();
    if (!trimmed) return '';
    if (/^[a-zA-Z][a-zA-Z\d+\-.]*:/.test(trimmed)) {
      return isSafeUrl(trimmed) ? trimmed : '';
    }
    if (trimmed.startsWith('//')) return '';
    return 'https://' + trimmed;
  }

  function isPrivateOrLocalHost(hostname) {
    const h = String(hostname || '').toLowerCase().replace(/^\[|\]$/g, '');
    return (
      !h ||
      h === 'localhost' ||
      h === '0.0.0.0' ||
      h === '127.0.0.1' ||
      h === '::1' ||
      h.endsWith('.local') ||
      h.endsWith('.localhost') ||
      /^10\./.test(h) ||
      /^169\.254\./.test(h) ||
      /^192\.168\./.test(h) ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(h)
    );
  }

  HB.url = { isSafeUrl, normalizeUrl, isPrivateOrLocalHost };
})();
