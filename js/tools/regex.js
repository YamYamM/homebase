/* Regex Tester */
(function () {
  const HB = window.HB;
  const { h } = HB.dom;

  HB.tools.register({
    id: 'regex',
    title: 'Regex Tester',
    icon: '.*',
    group: 'developer',

    render(root) {
      const pattern = h('input', { type: 'text', class: 'form-control', placeholder: 'Pattern (e.g. (\\w+)@(\\w+\\.\\w+))', value: '(\\w+)@(\\w+\\.\\w+)' });
      const flags = h('input', { type: 'text', class: 'form-control', style: 'width:80px;', value: 'g', placeholder: 'gim' });
      const input = h('textarea', { class: 'ws-textarea', placeholder: 'Paste test text here...', value: 'Contact alice@example.com or bob@homebase.local' });
      const output = h('div', { class: 'dev-output' });

      function run() {
        if (!pattern.value) {
          output.textContent = 'Enter a regex pattern...';
          return;
        }
        try {
          const re = new RegExp(pattern.value, flags.value);
          const text = input.value;
          const matches = [];
          if (re.global) {
            let m;
            let guard = 0;
            while ((m = re.exec(text)) !== null && guard++ < 500) {
              matches.push(m);
              if (m[0] === '') re.lastIndex++;
            }
          } else {
            const m = re.exec(text);
            if (m) matches.push(m);
          }

          if (!matches.length) {
            output.textContent = '0 matches';
            return;
          }
          output.textContent = `${matches.length} match(es):\n\n` + matches.map((m, i) => {
            const groups = m.slice(1).map((g, gi) => `  $${gi + 1}: ${g ?? 'undefined'}`).join('\n');
            return `#${i + 1} [index ${m.index}]: "${m[0]}"${groups ? '\n' + groups : ''}`;
          }).join('\n\n');
        } catch (err) {
          output.textContent = 'Regex Error: ' + err.message;
        }
      }

      pattern.addEventListener('input', run);
      flags.addEventListener('input', run);
      input.addEventListener('input', run);
      run();

      root.append(
        h('div', { class: 'dev-controls', style: 'margin-top:0;margin-bottom:10px;' },
          h('div', { style: 'flex:1;min-width:200px;' }, pattern),
          flags
        ),
        h('div', { class: 'dev-grid' }, input, output)
      );
    }
  });
})();
