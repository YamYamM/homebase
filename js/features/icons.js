/* icons.js — favicon fetching (with retry backoff), monograms and image resizing. */
(function () {
  const HB = (window.HB = window.HB || {});
  const { normalizeUrl, isPrivateOrLocalHost } = HB.url;
  const { ICON_BACKOFF_KEY } = HB.constants;

  const ICON_SIZE = 64;
  const SOURCE_TIMEOUT_MS = 3500;
  const MAX_BACKOFF_MS = 24 * 60 * 60 * 1000;
  const BASE_BACKOFF_MS = 30 * 1000;

  function drawToDataUrl(img) {
    const canvas = document.createElement('canvas');
    canvas.width = ICON_SIZE;
    canvas.height = ICON_SIZE;
    canvas.getContext('2d').drawImage(img, 0, 0, ICON_SIZE, ICON_SIZE);
    return canvas.toDataURL('image/png');
  }

  function tryLoadImage(url, useCors) {
    return new Promise(resolve => {
      const img = new Image();
      if (useCors) img.crossOrigin = 'anonymous';
      const timer = setTimeout(() => { img.src = ''; resolve(''); }, SOURCE_TIMEOUT_MS);
      img.onload = () => {
        clearTimeout(timer);
        if (img.naturalWidth < 8) return resolve('');
        if (!useCors) return resolve(url);
        try { resolve(drawToDataUrl(img)); } catch { resolve(''); }
      };
      img.onerror = () => { clearTimeout(timer); resolve(''); };
      img.src = url;
    });
  }

  /** Tries a list of icon URLs in order and resolves with a PNG data URL (or direct URL if CORS is blocked), or '' if none worked. */
  async function fetchFaviconAsDataUrl(rawUrl) {
    let parsed;
    try { parsed = new URL(normalizeUrl(rawUrl)); } catch { return ''; }
    if (!['http:', 'https:'].includes(parsed.protocol) || isPrivateOrLocalHost(parsed.hostname)) return '';

    const sources = [
      `https://www.google.com/s2/favicons?domain=${encodeURIComponent(parsed.hostname)}&sz=64`,
      `https://icons.duckduckgo.com/ip3/${encodeURIComponent(parsed.hostname)}.ico`,
      `${parsed.origin}/favicon.ico`
    ];

    for (const url of sources) {
      const dataUrl = await tryLoadImage(url, true);
      if (dataUrl) return dataUrl;
      const directUrl = await tryLoadImage(url, false);
      if (directUrl) return directUrl;
    }
    return '';
  }

  /** Same as above, but remembers failures per host and backs off exponentially. */
  async function fetchFavicon(rawUrl, force = false) {
    let host;
    try { host = new URL(normalizeUrl(rawUrl)).hostname.toLowerCase(); } catch { return ''; }

    const backoff = HB.storage.getJSON(ICON_BACKOFF_KEY, {});
    const entry = backoff[host] || {};
    if (!force && entry.nextAt && Date.now() < entry.nextAt) return '';

    const icon = await fetchFaviconAsDataUrl(rawUrl);
    if (icon) {
      delete backoff[host];
      try { HB.storage.setJSON(ICON_BACKOFF_KEY, backoff); } catch {}
      return icon;
    }

    const attempts = Math.min((entry.attempts || 0) + 1, 12);
    const delay = Math.min(MAX_BACKOFF_MS, BASE_BACKOFF_MS * 2 ** (attempts - 1));
    backoff[host] = { attempts, nextAt: Date.now() + delay + Math.random() * Math.min(delay * 0.2, 5 * 60 * 1000) };
    try { HB.storage.setJSON(ICON_BACKOFF_KEY, backoff); } catch {}
    return '';
  }

  /** Reads an image File and resolves with a 64×64 PNG data URL. */
  function resizeImageFile(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = reject;
      reader.onload = () => {
        const img = new Image();
        img.onerror = reject;
        img.onload = () => resolve(drawToDataUrl(img));
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  function getMonogram(title, url) {
    const clean = (title || '').trim();
    if (clean) {
      const words = clean.split(/\s+/);
      if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
      return clean.slice(0, 2).toUpperCase();
    }
    try {
      return new URL(normalizeUrl(url)).hostname.replace(/^www\./, '').slice(0, 2).toUpperCase();
    } catch {
      return '🔗';
    }
  }

  HB.icons = { fetchFavicon, resizeImageFile, getMonogram };
})();
