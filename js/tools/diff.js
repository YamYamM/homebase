/* Diff Viewer — line diff based on the longest common subsequence. */
(function () {
  const HB = (window.HB = window.HB || {});
  const { h, clear } = HB.dom;

  const MAX_CELLS = 160000; // caps DP memory (~400 differing lines each after prefix/suffix trim)

  /**
   * Pure: returns an array of { type: 'same'|'add'|'del', text } or null when the differing core is too large.
   */
  function diffLines(a, b) {
    let start = 0;
    while (start < a.length && start < b.length && a[start] === b[start]) start++;
    let endA = a.length - 1;
    let endB = b.length - 1;
    while (endA >= start && endB >= start && a[endA] === b[endB]) { endA--; endB--; }

    const midA = a.slice(start, endA + 1);
    const midB = b.slice(start, endB + 1);
    if (midA.length * midB.length > MAX_CELLS) return null;

    const ops = [];
    for (let k = 0; k < start; k++) ops.push({ type: 'same', text: a[k] });

    if (midA.length || midB.length) {
      const lcs = Array.from({ length: midA.length + 1 }, () => new Uint16Array(midB.length + 1));
      for (let i = midA.length - 1; i >= 0; i--) {
        for (let j = midB.length - 1; j >= 0; j--) {
          lcs[i][j] = midA[i] === midB[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
        }
      }

      let i = 0, j = 0;
      while (i < midA.length || j < midB.length) {
        if (i < midA.length && j < midB.length && midA[i] === midB[j]) {
          ops.push({ type: 'same', text: midA[i] }); i++; j++;
        } else if (j < midB.length && (i === midA.length || lcs[i][j + 1] >= lcs[i + 1][j])) {
          ops.push({ type: 'add', text: midB[j++] });
        } else {
          ops.push({ type: 'del', text: midA[i++] });
        }
      }
    }

    for (let k = endA + 1; k < a.length; k++) ops.push({ type: 'same', text: a[k] });
    return ops;
  }

  const PREFIX = { same: '  ', add: '+ ', del: '- ' };

  HB.tools.register({
    id: 'diff',
    title: 'Diff Viewer',
    icon: '±',
    group: 'developer',

    render(root) {
      const left = h('textarea', { class: 'ws-textarea', placeholder: 'Original text' });
      const right = h('textarea', { class: 'ws-textarea', placeholder: 'Modified text' });
      const status = h('span', { class: 'status-text', 'aria-live': 'polite' });
      const output = h('pre', { class: 'dev-output dev-diff-output' });

      function compare() {
        clear(output);
        const ops = diffLines(left.value.split('\n'), right.value.split('\n'));
        if (!ops) { status.textContent = 'Differing region too large for detailed diff (limit ~400 differing lines each).'; return; }
        const frag = document.createDocumentFragment();
        let adds = 0, dels = 0;
        ops.forEach(op => {
          if (op.type === 'add') adds++;
          else if (op.type === 'del') dels++;
          frag.appendChild(h('div', { class: `diff-${op.type}`, text: PREFIX[op.type] + op.text }));
        });
        output.appendChild(frag);
        status.textContent = `${adds} additions · ${dels} removals`;
      }

      root.append(
        h('div', { class: 'dev-grid' }, left, right),
        h('div', { class: 'dev-controls' },
          h('button', { type: 'button', class: 'btn btn-sm btn-primary', text: 'Compare', onclick: compare }),
          status
        ),
        output
      );
    }
  });
})();
