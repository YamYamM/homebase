/* ticker.js (worker) — extension-mode 1s heartbeat; the Blob equivalent lives in js/core/worker.js. */
var t = setInterval(function () { postMessage(Date.now()); }, 1000);
onmessage = function (e) {
  if (e.data === 'stop') { clearInterval(t); close(); }
};
