/* UUID / Password Generator */
(function () {
  const HB = (window.HB = window.HB || {});
  const { h } = HB.dom;
  const { setOutput, copyButton } = HB.tools.ui;

  const LETTERS_AND_DIGITS = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  const SYMBOLS = '!@#$%^&*()-_=+[]{}?';

  function uuidV4() {
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = [...bytes].map(b => b.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }

  /* Rejection sampling eliminates modulo bias for uniform character selection */
  function password(length, useSymbols) {
    const alphabet = LETTERS_AND_DIGITS + (useSymbols ? SYMBOLS : '');
    const maxValid = Math.floor(0x100000000 / alphabet.length) * alphabet.length;
    const buf = new Uint32Array(Math.max(16, length));
    let out = '';
    while (out.length < length) {
      crypto.getRandomValues(buf);
      for (let i = 0; i < buf.length && out.length < length; i++) {
        if (buf[i] < maxValid) out += alphabet[buf[i] % alphabet.length];
      }
    }
    return out;
  }

  HB.tools.register({
    id: 'gen',
    title: 'UUID / Password Generator',
    label: 'UUID / Password',
    icon: '⚿',
    group: 'utilities',

    render(root) {
      const length = h('input', { type: 'number', class: 'form-control dev-w-xs', value: 20, min: 8, max: 64 });
      const symbols = h('input', { type: 'checkbox', checked: true });
      const output = h('div', { class: 'dev-output', 'aria-live': 'polite' });
      setOutput(output, 'Click Generate UUID v4 or Generate Password...', { placeholder: true });

      const generatePassword = () => {
        const len = Math.min(64, Math.max(8, Math.floor(Number(length.value) || 20)));
        length.value = len;
        setOutput(output, password(len, symbols.checked));
      };

      root.append(
        h('div', { class: 'dev-controls' },
          h('button', { type: 'button', class: 'btn btn-sm btn-primary', text: 'Generate UUID v4', onclick: () => setOutput(output, uuidV4()) }),
          h('label', { class: 'dev-inline-label' }, 'Length:', length),
          h('label', { class: 'dev-inline-label' }, symbols, 'Symbols'),
          h('button', { type: 'button', class: 'btn btn-sm', text: 'Generate Password', onclick: generatePassword }),
          copyButton(output, 'Copy', 'Copied generated value')
        ),
        output
      );
    }
  });
})();
