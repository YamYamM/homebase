/* Cron Expression Parser */
(function () {
  const HB = (window.HB = window.HB || {});
  const { h, debounce } = HB.dom;
  const { setOutput } = HB.tools.ui;

  HB.tools.register({
    id: 'cron',
    title: 'Cron Parser',
    icon: '⏱',
    group: 'developer',

    render(root) {
      const input = h('input', { type: 'text', class: 'form-control', value: '*/15 9-17 * * 1-5', placeholder: 'min hour dom month dow (e.g. 0 9 * * 1-5)' });
      const output = h('div', { class: 'dev-output', 'aria-live': 'polite' });

      function run() {
        try {
          const { parts, results } = HB.cron.nextRuns(input.value, 5);
          const [min, hour, dom, month, dow] = parts;
          const summary = `Fields: minute=${min} | hour=${hour} | day=${dom} | month=${month} | weekday=${dow}`;
          const list = results.length
            ? results.map((d, i) => `${i + 1}. ${d.toLocaleString()} (${d.toISOString()})`).join('\n')
            : 'No runs found within the next year.';
          setOutput(output, `${summary}\n\nNext 5 runs:\n${list}`);
        } catch (err) {
          setOutput(output, 'Cron Error: ' + err.message, { error: true });
        }
      }

      input.addEventListener('input', debounce(run, 150));
      run();

      root.append(
        h('div', { class: 'dev-controls dev-controls-top' },
          h('div', { class: 'dev-flex-1' }, input),
          ...[
            ['Every 15m', '*/15 * * * *'],
            ['Weekdays 9am', '0 9 * * 1-5'],
            ['Daily Midnight', '0 0 * * *']
          ].map(([label, val]) => h('button', { type: 'button', class: 'btn btn-sm', text: label, onclick: () => { input.value = val; run(); } }))
        ),
        output
      );
    }
  });
})();
