/* Timestamp Converter */
(function () {
  const HB = window.HB;
  const { h } = HB.dom;

  /** Pure: parse a unix timestamp (seconds or ms) or any Date-parsable string. Returns a Date or null. */
  function parse(value) {
    const text = String(value).trim();
    const date = /^-?\d+$/.test(text)
      ? new Date(Math.abs(Number(text)) < 1e12 ? Number(text) * 1000 : Number(text))
      : new Date(text);
    return isNaN(date.getTime()) ? null : date;
  }

  function describe(date) {
    return (
      `Unix (seconds):      ${Math.floor(date.getTime() / 1000)}\n` +
      `Unix (milliseconds): ${date.getTime()}\n` +
      `ISO 8601 (UTC):      ${date.toISOString()}\n` +
      `Local Time:          ${date.toString()}`
    );
  }

  const nowSeconds = () => Math.floor(Date.now() / 1000);

  HB.tools.register({
    id: 'time',
    title: 'Timestamp Converter',
    icon: '◷',
    group: 'utilities',

    render(root, ctx) {
      const input = h('input', { type: 'text', class: 'form-control', placeholder: 'Unix timestamp (sec or ms) or ISO date string...' });
      const output = h('div', { class: 'dev-output', text: 'Click "Now" or enter a timestamp/date...' });

      function convert() {
        const date = parse(input.value);
        output.textContent = date ? describe(date) : 'Invalid timestamp or date string.';
      }

      root.append(
        h('div', { class: 'dev-grid' },
          h('div', null,
            input,
            h('div', { class: 'dev-controls' },
              h('button', { class: 'btn btn-sm btn-primary', text: 'Convert', onclick: convert }),
              h('button', { class: 'btn btn-sm', text: 'Now', onclick: () => { input.value = nowSeconds(); convert(); } }),
              h('button', {
                class: 'btn btn-sm',
                text: 'Copy Current Unix (s)',
                onclick: () => { const now = String(nowSeconds()); ctx.dom.copyText(now, `Copied ${now}`); }
              })
            )
          ),
          h('div', null, output)
        )
      );
    }
  });
})();
