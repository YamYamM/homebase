/*
 * widgets/ambient.js — 3 Homarr-style local & visual widgets:
 *   service-status (localhost/LAN ping), iframe (local embed), ambient (quote/mantra)
 */
(function () {
  const HB = (window.HB = window.HB || {});
  const { h, clear, uid } = HB.dom;

  function updateWidgetConfig(widgetId, patchFn) {
    HB.store.update(s => {
      const target = (s.widgets || []).find(w => w.id === widgetId);
      if (!target) return;
      const next = { ...(target.config || {}) };
      patchFn(next);
      target.config = next;
    }, ['widgets']);
  }

  /**
   * Normalize local/LAN/public service URLs cleanly:
   *   "3000" or ":3000"        -> "http://localhost:3000"
   *   "localhost:3000"         -> "http://localhost:3000"
   *   "127.0.0.1:8080/health"  -> "http://127.0.0.1:8080/health"
   *   "http://..." / "https://"-> validated via HB.url.isSafeUrl
   */
  function normalizeServiceUrl(raw) {
    const trimmed = String(raw || '').trim();
    if (!trimmed) return '';
    if (/^:?\d{2,5}(\/.*)?$/.test(trimmed)) {
      const clean = trimmed.startsWith(':') ? trimmed.slice(1) : trimmed;
      return `http://localhost:${clean}`;
    }
    if (/^https?:\/\//i.test(trimmed)) {
      return HB.url.isSafeUrl(trimmed) ? trimmed : '';
    }
    // Host:port or local/private host without scheme -> default to http://
    const hostPart = trimmed.split('/')[0].split(':')[0];
    if (HB.url.isPrivateOrLocalHost(hostPart) || /^[a-z0-9.-]+:\d{2,5}(\/|$)/i.test(trimmed)) {
      const candidate = `http://${trimmed}`;
      return HB.url.isSafeUrl(candidate) ? candidate : '';
    }
    return HB.url.normalizeUrl(trimmed);
  }

  /* =====================================================================
   * 1. Local Service Status (Ping localhost / LAN HTTP services)
   * ===================================================================== */
  const DEFAULT_SERVICES = [
    { id: 'svc-1', name: 'Local Dev (3000)', url: 'http://localhost:3000' },
    { id: 'svc-2', name: 'API Server (8080)', url: 'http://localhost:8080' }
  ];

  async function probeUrl(url, timeoutMs = 2500) {
    if (!url || url === '#') return { up: false, ms: 0 };
    const start = performance.now();
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      await fetch(url, { mode: 'no-cors', cache: 'no-store', signal: ctrl.signal });
      clearTimeout(timer);
      return { up: true, ms: Math.max(1, Math.round(performance.now() - start)) };
    } catch {
      clearTimeout(timer);
      return { up: false, ms: 0 };
    }
  }

  HB.widgets.register({
    type: 'service-status',
    title: 'Local Service Status',
    description: 'Live HTTP/HTTPS reachability & latency checks for localhost ports or LAN apps.',
    icon: 'group-utilities',
    allowMultiple: true,
    defaultSize: { w: 4, h: 3 },
    minSize: { w: 3, h: 2 },
    maxSize: { w: 6, h: 5 },
    presets: [
      { label: '4×2', w: 4, h: 2 },
      { label: '4×3', w: 4, h: 3 },
      { label: '6×3', w: 6, h: 3 }
    ],

    getHeader() {
      return { title: 'Service Status' };
    },

    render(bodyEl, widget) {
      clear(bodyEl);
      let alive = true;
      const services = Array.isArray(widget.config?.services) ? widget.config.services : DEFAULT_SERVICES;

      const quickInput = h('input', {
        type: 'text',
        class: 'widget-inline-input',
        placeholder: 'Port or URL (e.g. 3000, localhost:8080)...'
      });

      function addQuickService() {
        const raw = quickInput.value.trim();
        if (!raw) return;
        const url = normalizeServiceUrl(raw);
        if (!url) {
          HB.dom.toast('Enter a valid port (e.g. 3000) or http(s):// URL');
          return;
        }
        const label = raw.replace(/^https?:\/\//i, '');
        updateWidgetConfig(widget.id, cfg => {
          const base = Array.isArray(cfg.services) ? cfg.services : DEFAULT_SERVICES;
          cfg.services = [...base, { id: uid('svc'), name: label, url }];
        });
        quickInput.value = '';
      }

      quickInput.addEventListener('keydown', e => { if (e.key === 'Enter') addQuickService(); });

      const addForm = h('div', { class: 'widget-inline-form' },
        quickInput,
        h('button', { type: 'button', class: 'btn btn-sm btn-primary', text: '+', title: 'Add endpoint', onclick: addQuickService })
      );

      const statusMeta = h('span', { class: 'wg-svc-hint', text: 'Checking HTTP endpoints...' });
      const list = h('div', { class: 'wg-svc-list' });
      const rows = new Map();

      services.forEach(svc => {
        const dot = h('span', { class: 'wg-svc-dot is-checking' });
        const msEl = h('span', { class: 'wg-svc-ms', text: '…' });
        const safeUrl = normalizeServiceUrl(svc.url) || '#';
        rows.set(svc.id, { svc, dot, msEl, safeUrl });
        list.appendChild(
          h('div', { class: 'wg-svc-item' },
            h('a', { class: 'wg-svc-row', href: safeUrl, target: '_blank', rel: 'noopener noreferrer', title: `${safeUrl} (HTTP reachability check)` },
              dot,
              h('span', { class: 'wg-svc-name', text: svc.name }),
              msEl
            ),
            h('button', {
              type: 'button',
              class: 'icon-btn',
              title: 'Remove service',
              text: '✕',
              onclick: () => updateWidgetConfig(widget.id, cfg => {
                const base = Array.isArray(cfg.services) ? cfg.services : DEFAULT_SERVICES;
                cfg.services = base.filter(x => x.id !== svc.id);
              })
            })
          )
        );
      });

      async function checkAll() {
        if (!rows.size) {
          statusMeta.textContent = 'Add a localhost port or HTTP URL above';
          return;
        }
        statusMeta.textContent = 'Checking...';
        let upCount = 0;
        await Promise.all([...rows.values()].map(async entry => {
          entry.dot.className = 'wg-svc-dot is-checking';
          entry.msEl.textContent = '…';
          const res = await probeUrl(entry.safeUrl);
          if (!alive) return;
          if (res.up) upCount++;
          entry.dot.className = `wg-svc-dot ${res.up ? 'is-up' : 'is-down'}`;
          entry.msEl.textContent = res.up ? `${res.ms}ms` : 'offline';
        }));
        if (!alive) return;
        const t = new Date().toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
        statusMeta.textContent = `${upCount}/${rows.size} up · ${t}`;
      }

      const bar = h('div', { class: 'wg-svc-bar' },
        statusMeta,
        h('button', { type: 'button', class: 'btn btn-sm', text: 'Refresh', onclick: checkAll })
      );

      bodyEl.append(addForm, bar, list);
      checkAll();
      const timerId = setInterval(checkAll, 30000);
      return () => {
        alive = false;
        clearInterval(timerId);
      };
    },

    renderConfig(container, widget, onSave) {
      const current = Array.isArray(widget.config?.services) ? widget.config.services : DEFAULT_SERVICES;
      const ta = h('textarea', {
        class: 'form-control',
        rows: 5,
        placeholder: 'Name | http://localhost:3000\nAPI | 8080',
        value: current.map(s => `${s.name} | ${s.url}`).join('\n')
      });
      container.append(
        h('div', { class: 'form-group' },
          h('label', { text: 'HTTP/HTTPS Services (one per line: Name | Port or URL)' }),
          ta
        ),
        h('p', { class: 'status-text', text: 'Uses browser fetch (no-cors) to check HTTP/HTTPS servers. Non-HTTP TCP ports (e.g. Postgres 5432) cannot be probed directly by a browser.' })
      );
      return () => {
        const parsed = ta.value
          .split('\n')
          .map(line => line.trim())
          .filter(Boolean)
          .map(line => {
            const [left, right] = line.split('|').map(s => s.trim());
            const url = normalizeServiceUrl(right || left);
            if (!url) return null;
            return { id: uid('svc'), name: right ? left : url.replace(/^https?:\/\//i, ''), url };
          })
          .filter(Boolean);
        onSave({ services: parsed });
      };
    }
  });

  /* =====================================================================
   * 2. Iframe / Live Local Embed
   * ===================================================================== */
  HB.widgets.register({
    type: 'iframe',
    title: 'Iframe Embed',
    description: 'Embed a local dashboard, docs, or web app inside a resizable tile.',
    icon: 'layers',
    allowMultiple: true,
    defaultSize: { w: 6, h: 4 },
    minSize: { w: 3, h: 3 },
    maxSize: { w: 12, h: 8 },
    presets: [
      { label: '4×3', w: 4, h: 3 },
      { label: '6×4', w: 6, h: 4 },
      { label: '8×5', w: 8, h: 5 },
      { label: '12×6', w: 12, h: 6 }
    ],

    getHeader(widget) {
      const url = normalizeServiceUrl(widget.config?.url || '');
      return {
        title: widget.config?.title || (url ? url.replace(/^https?:\/\//i, '').split('/')[0] : 'Iframe Embed'),
        headerAction: url
          ? { label: '↗', title: `Open ${url}`, onClick: () => window.open(url, '_blank', 'noopener,noreferrer') }
          : null
      };
    },

    render(bodyEl, widget) {
      clear(bodyEl);
      const url = normalizeServiceUrl(widget.config?.url || '');
      if (!url) {
        bodyEl.appendChild(
          h('div', { class: 'widget-empty' },
            h('span', { text: 'No URL configured yet.' }),
            h('button', {
              type: 'button',
              class: 'btn btn-sm btn-primary',
              text: 'Set Embed URL',
              onclick: () => HB.widgetPicker?.openConfig(widget.id)
            })
          )
        );
        return;
      }

      const frame = h('iframe', {
        class: 'wg-iframe',
        src: url,
        title: widget.config?.title || 'Embedded page',
        loading: 'lazy',
        referrerpolicy: 'no-referrer'
      });
      bodyEl.appendChild(frame);
    },

    renderConfig(container, widget, onSave) {
      const titleIn = h('input', {
        type: 'text',
        class: 'form-control',
        placeholder: 'e.g. Grafana, Storybook, Local Docs',
        value: widget.config?.title || ''
      });
      const urlIn = h('input', {
        type: 'text',
        class: 'form-control',
        placeholder: 'localhost:3000 or https://...',
        value: widget.config?.url || ''
      });
      container.append(
        h('div', { class: 'form-group' }, h('label', { text: 'Title' }), titleIn),
        h('div', { class: 'form-group' }, h('label', { text: 'Embed URL or local port' }), urlIn),
        h('p', { class: 'status-text', text: 'Works with localhost/LAN apps and embed-friendly pages (sites sending X-Frame-Options block framing).' })
      );
      return () => onSave({
        title: titleIn.value.trim(),
        url: normalizeServiceUrl(urlIn.value.trim()) || ''
      });
    }
  });

  /* =====================================================================
   * 3. Ambient Quote & Focus Card
   * ===================================================================== */
  const QUOTES_URL = 'data/quotes.txt';
  const FALLBACK_QUOTES = [
    { text: 'Simplicity is prerequisite for reliability.', author: 'Edsger W. Dijkstra' },
    { text: 'Make it work, make it right, make it fast.', author: 'Kent Beck' },
    { text: 'Less, but better.', author: 'Dieter Rams' },
    { text: 'Focus is a matter of deciding what things you are not going to do.', author: 'John Carmack' },
    { text: 'Small daily improvements over time lead to stunning results.', author: 'Robin Sharma' },
    { text: 'Well begun is half done.', author: 'Aristotle' },
    { text: 'Clarity precedes mastery.', author: 'Robin Sharma' },
    { text: 'The best way to predict the future is to invent it.', author: 'Alan Kay' }
  ];

  function parseQuotesText(raw) {
    if (typeof raw !== 'string' || !raw.trim()) return [];
    const out = [];
    const lines = raw.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line || line.startsWith('#')) continue;
      const sep = line.lastIndexOf('|');
      if (sep !== -1) {
        const text = line.slice(0, sep).trim();
        const author = line.slice(sep + 1).trim();
        if (text) out.push({ text, author });
      } else {
        out.push({ text: line, author: '' });
      }
    }
    return out;
  }

  function getDayOfYear() {
    const now = new Date();
    const start = new Date(now.getFullYear(), 0, 0);
    return Math.floor((now - start) / 86400000);
  }

  const embeddedQuotes = parseQuotesText(HB.data && HB.data.quotesText);
  let quoteList = embeddedQuotes.length ? embeddedQuotes : FALLBACK_QUOTES;
  let quoteFetchPromise = null;
  const quoteListeners = new Set();

  function loadQuotesFromTxt() {
    if (quoteFetchPromise) return quoteFetchPromise;
    if (!/^https?:$/i.test(window.location.protocol) || typeof fetch !== 'function') {
      return Promise.resolve(quoteList);
    }
    quoteFetchPromise = fetch(QUOTES_URL)
      .then(res => (res.ok ? res.text() : ''))
      .then(text => {
        const parsed = parseQuotesText(text);
        if (parsed.length) {
          quoteList = parsed;
          quoteListeners.forEach(fn => fn());
        }
        return quoteList;
      })
      .catch(() => quoteList);
    return quoteFetchPromise;
  }

  const FOCUS_BACKGROUNDS = [
    { id: 'misty-mountains', label: 'Misty Highlands', src: 'assets/focus/misty-mountains.jpg' },
    { id: 'quiet-forest', label: 'Pine Canyon', src: 'assets/focus/quiet-forest.jpg' },
    { id: 'ocean-horizon', label: 'Sea Cliffs', src: 'assets/focus/ocean-horizon.jpg' },
    { id: 'river-valley', label: 'Blue Fjord', src: 'assets/focus/river-valley.jpg' }
  ];

  function resolveFocusBackground(bgId) {
    if (bgId === 'none') return null;
    if (!bgId || bgId === 'rotate') {
      return FOCUS_BACKGROUNDS[getDayOfYear() % FOCUS_BACKGROUNDS.length];
    }
    return FOCUS_BACKGROUNDS.find(b => b.id === bgId) || null;
  }

  HB.widgets.register({
    type: 'ambient',
    title: 'Quote & Focus Card',
    description: 'Calm minimalist quote or personal mantra tile for your board.',
    icon: 'home',
    allowMultiple: true,
    defaultSize: { w: 4, h: 2 },
    minSize: { w: 3, h: 2 },
    maxSize: { w: 6, h: 4 },
    presets: [
      { label: '3×2', w: 3, h: 2 },
      { label: '4×2', w: 4, h: 2 },
      { label: '4×3', w: 4, h: 3 }
    ],

    getHeader() {
      return { title: 'Daily Focus' };
    },

    render(bodyEl, widget) {
      clear(bodyEl);
      const customText = (widget.config?.customText || '').trim();
      const customAuthor = (widget.config?.customAuthor || '').trim();
      const bg = resolveFocusBackground(widget.config?.bg);

      function resolveIdx() {
        const len = quoteList.length || 1;
        return Number.isInteger(widget.config?.quoteIdx)
          ? ((widget.config.quoteIdx % len) + len) % len
          : getDayOfYear() % len;
      }

      let idx = resolveIdx();

      const quoteEl = h('blockquote', { class: 'wg-quote-text' });
      const authorEl = h('cite', { class: 'wg-quote-author' });

      function paint() {
        if (customText) {
          quoteEl.textContent = `“${customText}”`;
          authorEl.textContent = customAuthor ? `— ${customAuthor}` : '';
        } else {
          const q = quoteList[idx % quoteList.length];
          quoteEl.textContent = `“${q.text}”`;
          authorEl.textContent = q.author ? `— ${q.author}` : '';
        }
      }

      const nextBtn = !customText
        ? h('button', {
            type: 'button',
            class: 'icon-btn wg-quote-next',
            title: 'Next quote',
            text: '↻',
            onclick: () => {
              idx = (idx + 1) % quoteList.length;
              paint();
              updateWidgetConfig(widget.id, cfg => { cfg.quoteIdx = idx; });
            }
          })
        : null;

      paint();
      const wrapProps = { class: `wg-quote-wrap${bg ? ' has-bg' : ''}` };
      if (bg) {
        wrapProps.style = `background-image: url('${bg.src}')`;
      }
      bodyEl.appendChild(
        h('div', wrapProps,
          quoteEl,
          h('div', { class: 'wg-quote-foot' }, authorEl, nextBtn)
        )
      );

      if (customText) return;

      const onUpdate = () => {
        idx = resolveIdx();
        paint();
      };
      quoteListeners.add(onUpdate);
      loadQuotesFromTxt();
      return () => quoteListeners.delete(onUpdate);
    },

    renderConfig(container, widget, onSave) {
      const textIn = h('textarea', {
        class: 'form-control',
        rows: 3,
        placeholder: 'Leave blank to use quotes from data/quotes.txt...',
        value: widget.config?.customText || ''
      });
      const authorIn = h('input', {
        type: 'text',
        class: 'form-control',
        placeholder: 'Author or caption (optional)',
        value: widget.config?.customAuthor || ''
      });
      const currentBg = widget.config?.bg || 'rotate';
      const bgSel = h('select', { class: 'form-control' },
        h('option', { value: 'rotate', text: 'Rotate daily', selected: currentBg === 'rotate' }),
        h('option', { value: 'none', text: 'None (theme default)', selected: currentBg === 'none' }),
        ...FOCUS_BACKGROUNDS.map(b => h('option', {
          value: b.id,
          text: b.label,
          selected: currentBg === b.id
        }))
      );
      container.append(
        h('div', { class: 'form-group' }, h('label', { text: 'Background Image' }), bgSel),
        h('div', { class: 'form-group' }, h('label', { text: 'Custom Quote / Mantra' }), textIn),
        h('div', { class: 'form-group' }, h('label', { text: 'Author / Attribution' }), authorIn)
      );
      return () => onSave({
        bg: bgSel.value,
        customText: textIn.value.trim(),
        customAuthor: authorIn.value.trim()
      });
    }
  });
})();
