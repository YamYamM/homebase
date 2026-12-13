/* env.js — runtime/browser detection (HB.env) so features can branch on file://, Chrome, or Firefox. */
(function () {
  const HB = (window.HB = window.HB || {});
  const proto = location.protocol;
  const ua = navigator.userAgent || '';

  const isFirefoxExt = proto === 'moz-extension:';
  const isChromiumExt = proto === 'chrome-extension:';
  const isExtension = isFirefoxExt || isChromiumExt;

  let browser = 'other';
  if (isFirefoxExt || /Firefox\//.test(ua)) browser = 'firefox';
  else if (/Edg\//.test(ua)) browser = 'edge';
  else if (/Chrome\/|Chromium\/|CriOS\//.test(ua) || isChromiumExt) browser = 'chrome';
  else if (/Safari\//.test(ua)) browser = 'safari';

  const runtime = isExtension ? 'extension' : proto === 'file:' ? 'file' : 'web';

  HB.env = {
    browser,
    runtime,
    isExtension,
    isFile: runtime === 'file',
    isFirefox: browser === 'firefox',
    isChromium: browser === 'chrome' || browser === 'edge'
  };

  // Expose to CSS for per-browser tweaks: html[data-browser="firefox"] { ... }
  const root = document.documentElement;
  root.setAttribute('data-browser', browser);
  root.setAttribute('data-runtime', runtime);
})();
