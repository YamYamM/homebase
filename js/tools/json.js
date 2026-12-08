/* JSON Formatter */
(function () {
  const HB = (window.HB = window.HB || {});
  const { h } = HB.dom;
  const { copyButton } = HB.tools.ui;

  /** Pure: returns { ok, text } so the UI layer stays trivial. */
  function transform(input, minify) {
    try {
      const parsed = JSON.parse(input);
      return { ok: true, text: minify ? JSON.stringify(parsed) : JSON.stringify(parsed, null, 2) };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  }

  HB.tools.register({
    id: 'json',
    title: 'JSON Formatter',
    icon: '{ }',
    group: 'developer',

    render(root) {
      const input = h('textarea', { class: 'ws-textarea', placeholder: 'Paste JSON here…' });
      const output = h('textarea', { class: 'ws-textarea', readOnly: true, placeholder: 'Formatted / minified JSON output…' });
      const status = h('div', { class: 'status-text', 'aria-live': 'polite' });

      function run(minify) {
        const result = transform(input.value, minify);
        output.value = result.ok ? result.text : '';
        status.textContent = result.ok ? 'Valid JSON' : 'Invalid JSON: ' + result.error;
        status.style.color = result.ok ? '' : 'var(--danger)';
      }

      root.append(
        input,
        h('div', { class: 'dev-controls' },
          h('button', { type: 'button', class: 'btn btn-sm btn-primary', text: 'Format', onclick: () => run(false) }),
          h('button', { type: 'button', class: 'btn btn-sm', text: 'Minify', onclick: () => run(true) }),
          copyButton(() => output.value, 'Copy output', 'JSON copied')
        ),
        output,
        status
      );
    }
  });
})();
