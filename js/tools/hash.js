/* Offline Hash Generator (Web Crypto API) */
(function () {
  const HB = window.HB;
  const { h } = HB.dom;

  async function digest(algo, text) {
    const data = new TextEncoder().encode(text);
    const buf = await crypto.subtle.digest(algo, data);
    return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
  }

  HB.tools.register({
    id: 'hash',
    title: 'Hash Generator',
    icon: '#',
    group: 'utilities',

    render(root, ctx) {
      const algo = h('select', { class: 'select-pill' },
        ['SHA-256', 'SHA-512', 'SHA-384', 'SHA-1'].map(a => h('option', { value: a, text: a }))
      );
      const input = h('textarea', { class: 'ws-textarea', placeholder: 'Enter text to hash offline...' });
      const output = h('div', { class: 'dev-output', text: 'Digest appears here...' });

      async function run() {
        try {
          if (!crypto?.subtle) throw new Error('Web Crypto API unavailable in this context');
          output.textContent = await digest(algo.value, input.value);
        } catch (err) {
          output.textContent = 'Error: ' + err.message;
        }
      }

      input.addEventListener('input', run);
      algo.addEventListener('change', run);

      root.append(
        h('div', { class: 'dev-grid' },
          h('div', null,
            input,
            h('div', { class: 'dev-controls' },
              algo,
              h('button', { type: 'button', class: 'btn btn-sm btn-primary', text: 'Compute Hash', onclick: run })
            )
          ),
          h('div', null,
            output,
            h('div', { class: 'dev-controls' },
              h('button', { type: 'button', class: 'btn btn-sm', text: 'Copy Digest', onclick: () => ctx.dom.copyText(output.textContent, 'Hash copied') })
            )
          )
        )
      );
    }
  });
})();
