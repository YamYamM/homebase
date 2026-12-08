/* Timestamp Converter */
(function () {
  const HB = (window.HB = window.HB || {});
  const { h } = HB.dom;
  const { setOutput } = HB.tools.ui;

  /** Pure: parse a unix timestamp (seconds, fractional seconds, or ms) or any Date-parsable string. */
  function parse(value) {
    const text = String(value).trim();
    if (!text) return null;
    if (/^-?\d+(\.\d+)?$/.test(text)) {
      const num = Number(text);
      const isSeconds = text.includes('.') || Math.abs(num) < 1e12;
      const date = new Date(isSeconds ? num * 1000 : num);
      return Number.isNaN(date.getTime()) ? null : { date, mode: isSeconds ? 'seconds' : 'milliseconds' };
    }
    const date = new Date(text);
    return Number.isNaN(date.getTime()) ? null : { date, mode: 'date string' };
  }

  function describe({ date, mode }) {
    return (
      `Interpreted as:      ${mode}\n` +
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
      const input = h('input', { type: 'text', class: 'form-control', placeholder: 'Unix timestamp (sec, sec.ms, or ms) or ISO date string...' });
      const output = h('div', { class: 'dev-output', 'aria-live': 'polite' });
      setOutput(output, 'Click "Now" or enter a timestamp/date...', { placeholder: true });

      function convert() {
        const parsed = parse(input.value);
        if (parsed) setOutput(output, describe(parsed));
        else setOutput(output, 'Invalid timestamp or date string.', { error: true });
      }

      input.addEventListener('keydown', e => {
        if (e.key === 'Enter') { e.preventDefault(); convert(); }
      });

      root.append(
        h('div', { class: 'dev-grid' },
          h('div', null,
            input,
            h('div', { class: 'dev-controls' },
              h('button', { type: 'button', class: 'btn btn-sm btn-primary', text: 'Convert', onclick: convert }),
              h('button', { type: 'button', class: 'btn btn-sm', text: 'Now', onclick: () => { input.value = nowSeconds(); convert(); } }),
              h('button', {
                type: 'button',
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
