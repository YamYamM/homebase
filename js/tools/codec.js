/* Base64 / URL Encoder */
(function () {
  const HB = (window.HB = window.HB || {});
  const { h } = HB.dom;
  const { setOutput, copyButton } = HB.tools.ui;

  // Each mode is just data: add a row to add a button.
  const MODES = [
    { label: 'Base64 Encode', run: text => HB.encoding.utf8ToBase64(text) },
    { label: 'Base64 Decode', run: text => HB.encoding.base64ToUtf8(text.trim()) },
    { label: 'URL Encode', run: text => encodeURIComponent(text) },
    { label: 'URL Decode', run: text => decodeURIComponent(text) }
  ];

  HB.tools.register({
    id: 'codec',
    title: 'Base64 / URL Encoder',
    label: 'Base64 / URL',
    icon: '↔',
    group: 'utilities',

    render(root) {
      const input = h('textarea', { class: 'ws-textarea', placeholder: 'Enter text, Base64, or URL-encoded string...' });
      const output = h('div', { class: 'dev-output', 'aria-live': 'polite' });
      setOutput(output, 'Output appears here...', { placeholder: true });

      function run(mode) {
        try { setOutput(output, mode.run(input.value)); }
        catch (err) { setOutput(output, 'Error: ' + err.message, { error: true }); }
      }

      root.append(
        h('div', { class: 'dev-grid' },
          h('div', null,
            input,
            h('div', { class: 'dev-controls' },
              MODES.map(mode => h('button', { type: 'button', class: 'btn btn-sm', text: mode.label, onclick: () => run(mode) }))
            )
          ),
          h('div', null,
            output,
            h('div', { class: 'dev-controls' }, copyButton(output, 'Copy Output', 'Output copied'))
          )
        )
      );
    }
  });
})();
