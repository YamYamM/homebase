/* Cron Expression Parser */
(function () {
  const HB = window.HB;
  const { h } = HB.dom;

  function matchField(expr, value, min, max) {
    if (expr === '*') return true;
    return expr.split(',').some(part => {
      const [rangePart, stepPart] = part.split('/');
      const step = stepPart ? Number(stepPart) : 1;
      if (!Number.isInteger(step) || step <= 0) throw new Error(`Invalid step "${part}"`);
      if (rangePart === '*') return (value - min) % step === 0;
      if (rangePart.includes('-')) {
        const [a, b] = rangePart.split('-').map(Number);
        if (!Number.isInteger(a) || !Number.isInteger(b) || a < min || b > max || a > b) throw new Error(`Invalid range "${part}"`);
        return value >= a && value <= b && (value - a) % step === 0;
      }
      const single = Number(rangePart);
      if (!Number.isInteger(single) || single < min || single > max) throw new Error(`Out of bounds "${part}"`);
      return value === single;
    });
  }

  function nextRuns(expr, count = 5) {
    const parts = expr.trim().split(/\s+/);
    if (parts.length !== 5) throw new Error('Expected 5 fields: minute hour day-of-month month day-of-week');
    const [fMin, fHour, fDom, fMonth, fDow] = parts;

    const results = [];
    const cursor = new Date();
    cursor.setSeconds(0, 0);
    cursor.setMinutes(cursor.getMinutes() + 1);

    // Search up to 1 year ahead (525,600 minutes)
    for (let i = 0; i < 525600 && results.length < count; i++) {
      if (
        matchField(fMin, cursor.getMinutes(), 0, 59) &&
        matchField(fHour, cursor.getHours(), 0, 23) &&
        matchField(fDom, cursor.getDate(), 1, 31) &&
        matchField(fMonth, cursor.getMonth() + 1, 1, 12) &&
        matchField(fDow, cursor.getDay(), 0, 6)
      ) {
        results.push(new Date(cursor.getTime()));
      }
      cursor.setMinutes(cursor.getMinutes() + 1);
    }
    return { parts, results };
  }

  HB.tools.register({
    id: 'cron',
    title: 'Cron Parser',
    icon: '⏱',
    group: 'developer',

    render(root) {
      const input = h('input', { type: 'text', class: 'form-control', value: '*/15 9-17 * * 1-5', placeholder: 'min hour dom month dow (e.g. 0 9 * * 1-5)' });
      const output = h('div', { class: 'dev-output' });

      function run() {
        try {
          const { parts, results } = nextRuns(input.value, 5);
          const [min, hour, dom, month, dow] = parts;
          const summary = `Fields: minute=${min} | hour=${hour} | day=${dom} | month=${month} | weekday=${dow}`;
          const list = results.length
            ? results.map((d, i) => `${i + 1}. ${d.toLocaleString()} (${d.toISOString()})`).join('\n')
            : 'No runs found within the next year.';
          output.textContent = `${summary}\n\nNext 5 runs:\n${list}`;
        } catch (err) {
          output.textContent = 'Cron Error: ' + err.message;
        }
      }

      input.addEventListener('input', run);
      run();

      root.append(
        h('div', { class: 'dev-controls', style: 'margin-top:0;margin-bottom:10px;' },
          h('div', { style: 'flex:1;' }, input),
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
