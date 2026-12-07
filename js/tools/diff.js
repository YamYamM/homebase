/* Diff Viewer — line diff based on the longest common subsequence. */
(function () {
  const HB = window.HB;
  const { h, clear } = HB.dom;

  const MAX_CELLS = 160000; // caps memory for huge pasted inputs (~400 lines each)

  /**
   * Pure: returns an array of { type: 'same'|'add'|'del', text } or null when the input is too large.
   */
  function diffLines(a, b) {
    if (a.length * b.length > MAX_CELLS) return null;

    // lcs[i][j] = length of the LCS of a[i..] and b[j..]
    const lcs = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1));
    for (let i = a.length - 1; i >= 0; i--) {
      for (let j = b.length - 1; j >= 0; j--) {
        lcs[i][j] = a[i] === b[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
      }
    }

    const ops = [];
    let i = 0, j = 0;
    while (i < a.length || j < b.length) {
      if (i < a.length && j < b.length && a[i] === b[j]) {
        ops.push({ type: 'same', text: a[i] }); i++; j++;
      } else if (j < b.length && (i === a.length || lcs[i][j + 1] >= lcs[i + 1][j])) {
        ops.push({ type: 'add', text: b[j++] });
      } else {
        ops.push({ type: 'del', text: a[i++] });
      }
    }
    return ops;
  }

  const PREFIX = { same: '  ', add: '+ ', del: '- ' };

  HB.tools.register({
    id: 'diff',
    title: 'Diff Viewer',
    icon: '⇄',
    group: 'developer',

    render(root) {
      const left = h('textarea', { class: 'ws-textarea', placeholder: 'Original text' });
      const right = h('textarea', { class: 'ws-textarea', placeholder: 'Modified text' });
      const status = h('span', { class: 'status-text' });
      const output = h('pre', { class: 'dev-output', style: 'white-space:pre-wrap;overflow:auto;max-height:420px' });

      function compare() {
        clear(output);
        const ops = diffLines(left.value.split('\n'), right.value.split('\n'));
        if (!ops) { status.textContent = 'Inputs too large for detailed diff (limit ~400 lines each).'; return; }
        ops.forEach(op => output.appendChild(h('div', { class: `diff-${op.type}`, text: PREFIX[op.type] + op.text })));
        const count = type => ops.filter(op => op.type === type).length;
        status.textContent = `${count('add')} additions · ${count('del')} removals`;
      }

      root.append(
        h('div', { class: 'dev-grid' }, left, right),
        h('div', { class: 'dev-controls' },
          h('button', { class: 'btn btn-sm btn-primary', text: 'Compare', onclick: compare }),
          status
        ),
        output
      );
    }
  });
})();
