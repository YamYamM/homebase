/* regex.js (worker) — extension-mode regex worker; the Blob equivalent lives in js/tools/regex.js. */
importScripts('regex-exec.js');
onmessage = function (e) {
  var d = e.data;
  try {
    postMessage({ id: d.id, ok: true, result: self.HB.regexExec(d.pattern, d.flags, d.text, d.maxMatches) });
  } catch (err) {
    postMessage({ id: d.id, ok: false, error: err && err.message ? err.message : String(err) });
  }
};
