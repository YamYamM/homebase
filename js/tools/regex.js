/* Regex Tester — runs matching in a timeout-guarded Blob Web Worker to prevent ReDoS freezes. */
(function () {
  const HB = (window.HB = window.HB || {});
  const { h, debounce } = HB.dom;
  const { setOutput } = HB.tools.ui;
  const MAX_MATCHES = 500;
  const TIMEOUT_MS = 1500;

  /** Pure & self-contained so it can run either inside the Blob worker or as a main-thread fallback. */
  function execMatches(patternStr, flagsStr, text, maxMatches) {
    const re = new RegExp(patternStr, flagsStr);
    const matches = [];
    let truncated = false;
    const serialize = m => ({
      value: m[0],
      index: m.index,
      captures: m.slice(1),
      groups: m.groups ? Object.assign({}, m.groups) : null
    });
    if (re.global || re.sticky) {
      let m;
      while ((m = re.exec(text)) !== null) {
        if (matches.length >= maxMatches) { truncated = true; break; }
        matches.push(serialize(m));
        if (m[0] === '') {
          const cp = text.codePointAt(re.lastIndex);
          re.lastIndex += (re.unicode && cp !== undefined && cp > 0xffff) ? 2 : 1;
          if (re.lastIndex > text.length) break;
        }
      }
    } else {
      const m = re.exec(text);
      if (m) matches.push(serialize(m));
    }
    return { matches, truncated };
  }

  const WORKER_SRC = `${execMatches.toString()}
onmessage = function (e) {
  var d = e.data;
  try {
    postMessage({ id: d.id, ok: true, result: execMatches(d.pattern, d.flags, d.text, d.maxMatches) });
  } catch (err) {
    postMessage({ id: d.id, ok: false, error: err && err.message ? err.message : String(err) });
  }
};`;

  function formatMatches(matches, truncated) {
    if (!matches.length) return '0 matches';
    const header = `${matches.length} match(es)${truncated ? ` (truncated at ${MAX_MATCHES})` : ''}:`;
    const body = matches.map((m, i) => {
      const lines = [];
      m.captures.forEach((g, gi) => lines.push(`  $${gi + 1}: ${g ?? 'undefined'}`));
      if (m.groups) {
        Object.entries(m.groups).forEach(([k, v]) => lines.push(`  <${k}>: ${v ?? 'undefined'}`));
      }
      return `#${i + 1} [index ${m.index}]: "${m.value}"${lines.length ? '\n' + lines.join('\n') : ''}`;
    }).join('\n\n');
    return `${header}\n\n${body}`;
  }

  HB.tools.register({
    id: 'regex',
    title: 'Regex Tester',
    icon: '.*',
    group: 'developer',

    render(root) {
      const pattern = h('input', { type: 'text', class: 'form-control', placeholder: 'Pattern (e.g. (\\w+)@(\\w+\\.\\w+))', value: '(\\w+)@(\\w+\\.\\w+)' });
      const flags = h('input', { type: 'text', class: 'form-control dev-w-sm', value: 'g', placeholder: 'gim' });
      const input = h('textarea', { class: 'ws-textarea', placeholder: 'Paste test text here...', value: 'Contact alice@example.com or bob@homebase.local' });
      const output = h('div', { class: 'dev-output', 'aria-live': 'polite' });

      let workerHandle = null;
      let workerBusy = false;
      let workerUnavailable = false;
      let timeoutId = null;
      let pendingNoticeId = null;
      let reqId = 0;

      function clearTimers() {
        if (timeoutId) { clearTimeout(timeoutId); timeoutId = null; }
        if (pendingNoticeId) { clearTimeout(pendingNoticeId); pendingNoticeId = null; }
      }

      function killWorker() {
        clearTimers();
        if (workerHandle) {
          workerHandle.terminate();
          workerHandle = null;
        }
        workerBusy = false;
      }

      function runSync(patternStr, flagsStr, text) {
        try {
          const { matches, truncated } = execMatches(patternStr, flagsStr, text, MAX_MATCHES);
          setOutput(output, formatMatches(matches, truncated));
        } catch (err) {
          setOutput(output, 'Regex Error: ' + err.message, { error: true });
        }
      }

      function run() {
        const id = ++reqId;
        clearTimers();
        if (workerBusy) killWorker();

        const patternStr = pattern.value;
        const flagsStr = flags.value;
        const text = input.value;

        if (!patternStr) {
          setOutput(output, 'Enter a regex pattern...', { placeholder: true });
          return;
        }

        // Validate syntax synchronously for instant feedback before dispatching to the worker.
        try {
          new RegExp(patternStr, flagsStr);
        } catch (err) {
          setOutput(output, 'Regex Error: ' + err.message, { error: true });
          return;
        }

        if (!workerUnavailable && !workerHandle && HB.worker) {
          workerHandle = HB.worker.create(WORKER_SRC);
          if (!workerHandle) workerUnavailable = true;
        }

        if (workerHandle) {
          const handle = workerHandle;
          workerBusy = true;
          handle.worker.onmessage = e => {
            handle.revoke();
            if (!e.data || e.data.id !== reqId) return;
            clearTimers();
            workerBusy = false;
            if (e.data.ok) {
              setOutput(output, formatMatches(e.data.result.matches, e.data.result.truncated));
            } else {
              setOutput(output, 'Regex Error: ' + e.data.error, { error: true });
            }
          };
          handle.worker.onerror = () => {
            workerUnavailable = true;
            killWorker();
            if (id === reqId) runSync(patternStr, flagsStr, text);
          };

          pendingNoticeId = setTimeout(() => {
            if (id === reqId && workerBusy) setOutput(output, 'Matching…', { placeholder: true });
          }, 150);

          timeoutId = setTimeout(() => {
            if (id !== reqId) return;
            killWorker();
            setOutput(output, `Regex timed out (>${TIMEOUT_MS / 1000}s) — possible catastrophic backtracking.`, { error: true });
          }, TIMEOUT_MS);

          handle.worker.postMessage({ id, pattern: patternStr, flags: flagsStr, text, maxMatches: MAX_MATCHES });
          return;
        }

        runSync(patternStr, flagsStr, text);
      }

      const debouncedRun = debounce(run, 180);
      pattern.addEventListener('input', debouncedRun);
      flags.addEventListener('input', debouncedRun);
      input.addEventListener('input', debouncedRun);
      run();

      root.append(
        h('div', { class: 'dev-controls dev-controls-top' },
          h('div', { class: 'dev-flex-1' }, pattern),
          flags
        ),
        h('div', { class: 'dev-grid' }, input, output)
      );
    }
  });
})();
