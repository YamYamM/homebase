/* Regex Tester */
(function () {
  const HB = (window.HB = window.HB || {});
  const { h, debounce } = HB.dom;
  const { setOutput } = HB.tools.ui;
  const MAX_MATCHES = 500;

  function runRegex(patternStr, flagsStr, text) {
    const re = new RegExp(patternStr, flagsStr);
    const matches = [];
    let truncated = false;
    if (re.global || re.sticky) {
      let m;
      while ((m = re.exec(text)) !== null) {
        if (matches.length >= MAX_MATCHES) { truncated = true; break; }
        matches.push(m);
        if (m[0] === '') {
          const cp = text.codePointAt(re.lastIndex);
          re.lastIndex += (re.unicode && cp !== undefined && cp > 0xffff) ? 2 : 1;
          if (re.lastIndex > text.length) break;
        }
      }
    } else {
      const m = re.exec(text);
      if (m) matches.push(m);
    }
    return { matches, truncated };
  }

  function formatMatches(matches, truncated) {
    if (!matches.length) return '0 matches';
    const header = `${matches.length} match(es)${truncated ? ` (truncated at ${MAX_MATCHES})` : ''}:`;
    const body = matches.map((m, i) => {
      const lines = [];
      m.slice(1).forEach((g, gi) => lines.push(`  $${gi + 1}: ${g ?? 'undefined'}`));
      if (m.groups) {
        Object.entries(m.groups).forEach(([k, v]) => lines.push(`  <${k}>: ${v ?? 'undefined'}`));
      }
      return `#${i + 1} [index ${m.index}]: "${m[0]}"${lines.length ? '\n' + lines.join('\n') : ''}`;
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

      function run() {
        if (!pattern.value) {
          setOutput(output, 'Enter a regex pattern...', { placeholder: true });
          return;
        }
        try {
          const { matches, truncated } = runRegex(pattern.value, flags.value, input.value);
          setOutput(output, formatMatches(matches, truncated));
        } catch (err) {
          setOutput(output, 'Regex Error: ' + err.message, { error: true });
        }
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
