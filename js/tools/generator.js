/* UUID / Password Generator */
(function () {
  const HB = window.HB;
  const { h } = HB.dom;

  const LETTERS_AND_DIGITS = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  const SYMBOLS = '!@#$%^&*()-_=+[]{}?';

  function uuidV4() {
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = [...bytes].map(b => b.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }

  function password(length, useSymbols) {
    const alphabet = LETTERS_AND_DIGITS + (useSymbols ? SYMBOLS : '');
    const random = crypto.getRandomValues(new Uint32Array(length));
    return [...random].map(n => alphabet[n % alphabet.length]).join('');
  }

  HB.tools.register({
    id: 'gen',
    title: 'UUID / Password Generator',
    label: 'UUID / Password',
    icon: '⚿',
    group: 'utilities',

    render(root, ctx) {
      const length = h('input', {
        type: 'number', value: 20, min: 8, max: 64,
        style: 'width:58px;padding:4px;border-radius:6px;border:1px solid var(--border);background:var(--bg-input);'
      });
      const symbols = h('input', { type: 'checkbox', checked: true });
      const output = h('div', { class: 'dev-output', text: 'Click Generate UUID v4 or Generate Password...' });

      const generatePassword = () => {
        const len = Math.min(64, Math.max(8, Number(length.value) || 20));
        output.textContent = password(len, symbols.checked);
      };

      root.append(
        h('div', { class: 'dev-controls' },
          h('button', { class: 'btn btn-sm btn-primary', text: 'Generate UUID v4', onclick: () => { output.textContent = uuidV4(); } }),
          h('label', { style: 'font-size:0.8rem;' }, 'Length: ', length),
          h('label', { style: 'font-size:0.8rem;' }, symbols, ' Symbols'),
          h('button', { class: 'btn btn-sm', text: 'Generate Password', onclick: generatePassword }),
          h('button', { class: 'btn btn-sm', text: 'Copy', onclick: () => ctx.dom.copyText(output.textContent, 'Copied generated value') })
        ),
        output
      );
    }
  });
})();
