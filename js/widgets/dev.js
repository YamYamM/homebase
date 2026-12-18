/*
 * widgets/dev.js — 4 offline developer micro-widgets:
 *   snippets (command cheatsheet), calculator (safe parser), timestamp, keygen
 */
(function () {
  const HB = (window.HB = window.HB || {});
  const { h, clear, uid, copyText } = HB.dom;

  function updateWidgetConfig(widgetId, patchFn) {
    HB.store.update(s => {
      const target = (s.widgets || []).find(w => w.id === widgetId);
      if (!target) return;
      const next = { ...(target.config || {}) };
      patchFn(next);
      target.config = next;
    }, ['widgets']);
  }

  /* =====================================================================
   * 1. Command / Snippet Cheatsheet
   * ===================================================================== */
  const DEFAULT_SNIPPETS = [
    { id: 'sn-1', label: 'Git status', cmd: 'git status -sb' },
    { id: 'sn-2', label: 'Docker ps', cmd: 'docker ps --format "table {{.Names}}\\t{{.Status}}\\t{{.Ports}}"' },
    { id: 'sn-3', label: 'Local HTTP', cmd: 'python3 -m http.server 8000' }
  ];

  HB.widgets.register({
    type: 'snippets',
    title: 'Command Cheatsheet',
    description: 'One-click-copy shell, git, docker, or kubectl snippets.',
    icon: 'group-developer',
    allowMultiple: true,
    defaultSize: { w: 4, h: 3 },
    minSize: { w: 3, h: 2 },
    maxSize: { w: 8, h: 6 },
    presets: [
      { label: '4×3', w: 4, h: 3 },
      { label: '6×3', w: 6, h: 3 },
      { label: '6×5', w: 6, h: 5 }
    ],

    getHeader() {
      return { title: 'Commands' };
    },

    render(bodyEl, widget) {
      clear(bodyEl);
      const labelIn = h('input', { type: 'text', class: 'widget-inline-input wg-snip-label-in', placeholder: 'Label' });
      const cmdIn = h('input', { type: 'text', class: 'widget-inline-input', placeholder: 'Command to copy...' });

      function addSnippet() {
        const cmd = cmdIn.value.trim();
        if (!cmd) return;
        const label = labelIn.value.trim() || cmd.split(/\s+/)[0];
        updateWidgetConfig(widget.id, cfg => {
          const base = Array.isArray(cfg.items) ? cfg.items : DEFAULT_SNIPPETS;
          cfg.items = [...base, { id: uid('sn'), label, cmd }];
        });
        labelIn.value = '';
        cmdIn.value = '';
      }

      cmdIn.addEventListener('keydown', e => { if (e.key === 'Enter') addSnippet(); });

      const form = h('div', { class: 'widget-inline-form' },
        labelIn,
        cmdIn,
        h('button', { type: 'button', class: 'btn btn-sm btn-primary', text: '+', title: 'Add snippet', onclick: addSnippet })
      );

      const items = Array.isArray(widget.config?.items) ? widget.config.items : DEFAULT_SNIPPETS;
      const list = h('div', { class: 'wg-snip-list' });

      if (!items.length) {
        list.appendChild(h('div', { class: 'widget-empty-compact', text: 'Add a command above for 1-click copy.' }));
      } else {
        items.forEach(item => {
          list.appendChild(
            h('div', { class: 'wg-snip-row' },
              h('button', {
                type: 'button',
                class: 'wg-snip-copy',
                title: `Copy: ${item.cmd}`,
                onclick: () => copyText(item.cmd, `Copied "${item.label}"`)
              },
                h('span', { class: 'wg-snip-label', text: item.label }),
                h('code', { class: 'wg-snip-code', text: item.cmd })
              ),
              h('button', {
                type: 'button', class: 'icon-btn', title: 'Remove', text: '✕',
                onclick: () => updateWidgetConfig(widget.id, cfg => {
                  const base = Array.isArray(cfg.items) ? cfg.items : DEFAULT_SNIPPETS;
                  cfg.items = base.filter(x => x.id !== item.id);
                })
              })
            )
          );
        });
      }

      bodyEl.append(form, list);
    }
  });

  /* =====================================================================
   * 2. Quick Calculator (Safe recursive-descent arithmetic + px/rem/hex/bin)
   * ===================================================================== */
  function safeEvalArithmetic(expr) {
    const tokens = [];
    let i = 0;
    while (i < expr.length) {
      const ch = expr[i];
      if (/\s/.test(ch)) { i++; continue; }
      if ('+-*/%^()'.includes(ch)) { tokens.push(ch); i++; continue; }
      const numMatch = expr.slice(i).match(/^(?:0x[0-9a-fA-F]+|0b[01]+|\d+(?:\.\d+)?)/);
      if (numMatch) {
        const raw = numMatch[0];
        const val = raw.startsWith('0x') || raw.startsWith('0X')
          ? parseInt(raw, 16)
          : raw.startsWith('0b') || raw.startsWith('0B')
            ? parseInt(raw.slice(2), 2)
            : Number(raw);
        tokens.push(val);
        i += raw.length;
        continue;
      }
      return null;
    }
    if (!tokens.length) return null;

    let pos = 0;
    const peek = () => tokens[pos];
    const next = () => tokens[pos++];

    function parseExpr() {
      let left = parseTerm();
      if (left === null) return null;
      while (peek() === '+' || peek() === '-') {
        const op = next();
        const right = parseTerm();
        if (right === null) return null;
        left = op === '+' ? left + right : left - right;
      }
      return left;
    }

    function parseTerm() {
      let left = parsePow();
      if (left === null) return null;
      while (peek() === '*' || peek() === '/' || peek() === '%') {
        const op = next();
        const right = parsePow();
        if (right === null) return null;
        if (op === '*') left *= right;
        else if (op === '/') left = right === 0 ? NaN : left / right;
        else left = right === 0 ? NaN : left % right;
      }
      return left;
    }

    function parsePow() {
      const base = parseUnary();
      if (base === null) return null;
      if (peek() === '^') {
        next();
        const exp = parsePow();
        if (exp === null) return null;
        return Math.pow(base, exp);
      }
      return base;
    }

    function parseUnary() {
      if (peek() === '+') { next(); return parseUnary(); }
      if (peek() === '-') { next(); const v = parseUnary(); return v === null ? null : -v; }
      if (peek() === '(') {
        next();
        const v = parseExpr();
        if (peek() !== ')') return null;
        next();
        return v;
      }
      const tok = next();
      return typeof tok === 'number' ? tok : null;
    }

    const res = parseExpr();
    if (res === null || pos !== tokens.length || !Number.isFinite(res)) return null;
    return res;
  }

  function evaluateCalcInput(raw) {
    const trimmed = raw.trim();
    if (!trimmed) return '';
    const pxToRem = trimmed.match(/^(-?\d+(?:\.\d+)?)\s*px\s+to\s+rem$/i);
    if (pxToRem) return `${+(Number(pxToRem[1]) / 16).toFixed(4)}rem`;
    const remToPx = trimmed.match(/^(-?\d+(?:\.\d+)?)\s*rem\s+to\s+px$/i);
    if (remToPx) return `${+(Number(remToPx[1]) * 16).toFixed(2)}px`;
    const toHex = trimmed.match(/^(.+?)\s+to\s+hex$/i);
    if (toHex) {
      const n = safeEvalArithmetic(toHex[1]);
      return n !== null ? `0x${Math.trunc(n).toString(16).toUpperCase()}` : 'Invalid';
    }
    const toBin = trimmed.match(/^(.+?)\s+to\s+bin$/i);
    if (toBin) {
      const n = safeEvalArithmetic(toBin[1]);
      return n !== null ? `0b${Math.trunc(n).toString(2)}` : 'Invalid';
    }
    const n = safeEvalArithmetic(trimmed);
    if (n === null) return 'Invalid';
    return String(Number(n.toFixed(8)));
  }

  HB.widgets.register({
    type: 'calculator',
    title: 'Quick Calculator',
    description: 'Safe inline math, hex/bin, and px ↔ rem scratch calculator.',
    icon: 'tool-converter',
    allowMultiple: true,
    defaultSize: { w: 3, h: 3 },
    minSize: { w: 3, h: 2 },
    maxSize: { w: 5, h: 4 },
    presets: [
      { label: '3×2', w: 3, h: 2 },
      { label: '3×3', w: 3, h: 3 },
      { label: '4×3', w: 4, h: 3 }
    ],

    getHeader() {
      return { title: 'Calculator' };
    },

    render(bodyEl) {
      clear(bodyEl);
      const history = [];
      const input = h('input', {
        type: 'text',
        class: 'widget-inline-input wg-calc-input',
        placeholder: '(1440 - 286) / 12  or  24px to rem'
      });
      const resultBtn = h('button', {
        type: 'button',
        class: 'wg-calc-result',
        title: 'Click to copy result',
        text: '—',
        onclick: () => {
          const val = resultBtn.dataset.val;
          if (val) copyText(val, `Copied ${val}`);
        }
      });
      const histEl = h('div', { class: 'wg-calc-hist' });

      function updateLive() {
        const res = evaluateCalcInput(input.value);
        if (!res || res === 'Invalid') {
          resultBtn.textContent = input.value.trim() ? '…' : '—';
          resultBtn.dataset.val = '';
        } else {
          resultBtn.textContent = `= ${res}`;
          resultBtn.dataset.val = res;
        }
      }

      input.addEventListener('input', updateLive);
      input.addEventListener('keydown', e => {
        if (e.key === 'Enter' && resultBtn.dataset.val) {
          history.unshift({ expr: input.value.trim(), res: resultBtn.dataset.val });
          if (history.length > 5) history.pop();
          clear(histEl);
          history.forEach(item => {
            histEl.appendChild(
              h('button', {
                type: 'button',
                class: 'wg-calc-hist-row',
                onclick: () => copyText(item.res, `Copied ${item.res}`)
              },
                h('span', { text: item.expr }),
                h('strong', { text: item.res })
              )
            );
          });
        }
      });

      bodyEl.append(input, resultBtn, histEl);
    }
  });

  /* =====================================================================
   * 3. Live Timestamp / Epoch
   * ===================================================================== */
  HB.widgets.register({
    type: 'timestamp',
    title: 'Live Timestamp',
    description: 'Live Unix epoch & ISO-8601 clock with 1-click copy and converter.',
    icon: 'tool-time',
    allowMultiple: true,
    defaultSize: { w: 4, h: 2 },
    minSize: { w: 3, h: 2 },
    maxSize: { w: 6, h: 3 },
    presets: [
      { label: '3×2', w: 3, h: 2 },
      { label: '4×2', w: 4, h: 2 },
      { label: '6×2', w: 6, h: 2 }
    ],

    getHeader() {
      return { title: 'Timestamp' };
    },

    render(bodyEl) {
      clear(bodyEl);
      const epochBtn = h('button', { type: 'button', class: 'wg-ts-chip', title: 'Copy Unix seconds' });
      const isoBtn = h('button', { type: 'button', class: 'wg-ts-chip', title: 'Copy ISO-8601 UTC' });
      const convIn = h('input', { type: 'text', class: 'widget-inline-input', placeholder: 'Convert epoch or ISO date...' });
      const convOut = h('button', {
        type: 'button',
        class: 'wg-ts-out',
        title: 'Click to copy converted value',
        onclick: () => {
          const val = convOut.dataset.val;
          if (val) copyText(val, `Copied ${val}`);
        }
      });

      function tick() {
        const now = new Date();
        const sec = String(Math.floor(now.getTime() / 1000));
        const iso = now.toISOString();
        epochBtn.textContent = sec;
        epochBtn.onclick = () => copyText(sec, 'Copied Unix timestamp');
        isoBtn.textContent = iso.replace('T', ' ').slice(0, 19) + 'Z';
        isoBtn.onclick = () => copyText(iso, 'Copied ISO timestamp');
      }

      convIn.addEventListener('input', () => {
        const raw = convIn.value.trim();
        if (!raw) { convOut.textContent = ''; convOut.dataset.val = ''; return; }
        if (/^-?\d{9,13}$/.test(raw)) {
          const ms = raw.length <= 10 ? Number(raw) * 1000 : Number(raw);
          const d = new Date(ms);
          if (Number.isNaN(d.getTime())) {
            convOut.textContent = 'Invalid epoch';
            convOut.dataset.val = '';
          } else {
            const iso = d.toISOString();
            convOut.textContent = iso;
            convOut.dataset.val = iso;
          }
        } else {
          const d = new Date(raw);
          if (Number.isNaN(d.getTime())) {
            convOut.textContent = 'Invalid date';
            convOut.dataset.val = '';
          } else {
            const sec = String(Math.floor(d.getTime() / 1000));
            convOut.textContent = `${sec} (epoch s)`;
            convOut.dataset.val = sec;
          }
        }
      });

      bodyEl.append(
        h('div', { class: 'wg-ts-row' }, epochBtn, isoBtn),
        convIn,
        convOut
      );
      tick();
      const timerId = setInterval(tick, 1000);
      return () => clearInterval(timerId);
    }
  });

  /* =====================================================================
   * 4. Quick UUID & Secret Generator
   * ===================================================================== */
  function randomBytes(n) {
    const arr = new Uint8Array(n);
    crypto.getRandomValues(arr);
    return arr;
  }

  function genUuid() {
    if (crypto.randomUUID) return crypto.randomUUID();
    const b = randomBytes(16);
    b[6] = (b[6] & 0x0f) | 0x40;
    b[8] = (b[8] & 0x3f) | 0x80;
    const hex = [...b].map(x => x.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }

  function genHex(bytes = 32) {
    return [...randomBytes(bytes)].map(x => x.toString(16).padStart(2, '0')).join('');
  }

  function genBase64(bytes = 24) {
    const bin = String.fromCharCode(...randomBytes(bytes));
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function genPassword(len = 20) {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%^&*_-';
    const b = randomBytes(len);
    return [...b].map(x => chars[x % chars.length]).join('');
  }

  HB.widgets.register({
    type: 'keygen',
    title: 'UUID & Secret Gen',
    description: 'One-click generate & copy UUIDv4, hex/base64 tokens, or passwords.',
    icon: 'tool-gen',
    allowMultiple: true,
    defaultSize: { w: 3, h: 2 },
    minSize: { w: 3, h: 2 },
    maxSize: { w: 5, h: 3 },
    presets: [
      { label: '3×2', w: 3, h: 2 },
      { label: '4×2', w: 4, h: 2 },
      { label: '4×3', w: 4, h: 3 }
    ],

    getHeader() {
      return { title: 'Key & UUID Gen' };
    },

    render(bodyEl) {
      clear(bodyEl);
      const out = h('div', { class: 'wg-keygen-out', text: 'Click a button to generate & copy' });

      const makeBtn = (label, fn) => h('button', {
        type: 'button',
        class: 'btn btn-sm',
        text: label,
        onclick: () => {
          const val = fn();
          out.textContent = val;
          copyText(val, `Copied ${label}`);
        }
      });

      bodyEl.append(
        h('div', { class: 'wg-keygen-btns' },
          makeBtn('UUID v4', genUuid),
          makeBtn('Hex 32B', () => genHex(32)),
          makeBtn('Token', () => genBase64(24)),
          makeBtn('Password', () => genPassword(20))
        ),
        out
      );
    }
  });
})();
