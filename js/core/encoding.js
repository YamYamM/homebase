/* encoding.js — UTF-8 safe Base64 helpers (no deprecated escape/unescape). */
(function () {
  const HB = (window.HB = window.HB || {});

  function utf8ToBase64(text) {
    const bytes = new TextEncoder().encode(text);
    let binary = '';
    for (let i = 0; i < bytes.length; i += 0x8000) {
      binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    }
    return btoa(binary);
  }

  function base64ToUtf8(b64) {
    const binary = atob(b64);
    const bytes = Uint8Array.from(binary, ch => ch.charCodeAt(0));
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  }

  /** Decode a base64url segment (as used by JWT) into a parsed JSON value. */
  function base64UrlToJson(segment) {
    const padded = segment.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(segment.length / 4) * 4, '=');
    return JSON.parse(base64ToUtf8(padded));
  }

  HB.encoding = { utf8ToBase64, base64ToUtf8, base64UrlToJson };
})();
