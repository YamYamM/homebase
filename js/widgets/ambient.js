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
    { id: 'svc-1', name: 'Local Dev', url: 'http://localhost:3000' },
    { id: 'svc-2', name: 'API Server', url: 'http://localhost:8080' }
  ];

  const COMMON_PORT_NAMES = {
    '3000': 'Web App',
    '3001': 'Web App',
    '4200': 'Angular',
    '5000': 'Flask',
    '5173': 'Vite',
    '5174': 'Vite',
    '8000': 'API',
    '8080': 'Server',
    '8081': 'Server',
    '8443': 'HTTPS Server',
    '9000': 'Dashboard',
    '9090': 'Prometheus',
    '11434': 'Ollama'
  };

  const REFRESH_OPTIONS = [
    { label: 'Every 15s', value: 15 },
    { label: 'Every 30s', value: 30 },
    { label: 'Every 60s', value: 60 },
    { label: 'Every 2m', value: 120 },
    { label: 'Manual only', value: 0 }
  ];

  function parseServiceParts(urlStr) {
    const normalized = normalizeServiceUrl(urlStr);
    if (!normalized) return { scheme: 'http', host: 'localhost', port: '', path: '' };
    try {
      const u = new URL(normalized);
      const scheme = u.protocol === 'https:' ? 'https' : 'http';
      const path = (u.pathname && u.pathname !== '/' ? u.pathname : '') + u.search + u.hash;
      return {
        scheme,
        host: u.hostname || 'localhost',
        port: u.port || '',
        path
      };
    } catch {
      return { scheme: 'http', host: 'localhost', port: '', path: '' };
    }
  }

  function buildServiceUrl({ scheme = 'http', host = '', port = '', path = '' }) {
    let cleanScheme = scheme === 'https' ? 'https' : 'http';
    let cleanHost = String(host || '').trim();
    let cleanPort = String(port || '').trim().replace(/^:/, '');
    let cleanPath = String(path || '').trim();

    // If user pasted a full URL into Host, parse it gently
    if (/^https?:\/\//i.test(cleanHost)) {
      const parsed = parseServiceParts(cleanHost);
      cleanScheme = parsed.scheme;
      cleanHost = parsed.host;
      if (!cleanPort && parsed.port) cleanPort = parsed.port;
      if (!cleanPath && parsed.path) cleanPath = parsed.path;
    } else if (cleanHost.includes('/')) {
      const slashIdx = cleanHost.indexOf('/');
      if (!cleanPath) cleanPath = cleanHost.slice(slashIdx);
      cleanHost = cleanHost.slice(0, slashIdx);
    }

    // If user typed host:port into Host field
    const hostPortMatch = cleanHost.match(/^([a-z0-9.-]+):(\d{1,5})$/i);
    if (hostPortMatch) {
      cleanHost = hostPortMatch[1];
      if (!cleanPort) cleanPort = hostPortMatch[2];
    }

    if (!cleanHost) {
      if (!cleanPort) return { url: '', error: 'Enter a host or port.' };
      cleanHost = 'localhost';
    }

    if (cleanPort) {
      if (!/^\d{1,5}$/.test(cleanPort)) return { url: '', error: 'Port must be a number (1–65535).' };
      const portNum = Number(cleanPort);
      if (portNum < 1 || portNum > 65535) return { url: '', error: 'Port must be between 1 and 65535.' };
    }

    if (cleanPath && !cleanPath.startsWith('/')) {
      cleanPath = `/${cleanPath}`;
    }

    const candidate = `${cleanScheme}://${cleanHost}${cleanPort ? `:${cleanPort}` : ''}${cleanPath}`;
    const url = normalizeServiceUrl(candidate);
    if (!url) return { url: '', error: 'Enter a valid host, port, or URL.' };
    return { url, error: '' };
  }

  function formatEndpointBadge(urlStr) {
    const { host, port, path } = parseServiceParts(urlStr);
    const isLocal = host === 'localhost';
    const hostPart = isLocal && port ? '' : host;
    const portPart = port ? `:${port}` : '';
    const shortPath = path && path.length > 16 ? `${path.slice(0, 15)}…` : path;
    return `${hostPart}${portPart}${shortPath}`;
  }

  function createServiceEditorForm({ initial = {}, submitLabel = 'Add', onSubmit, onCancel }) {
    let scheme = initial.scheme === 'https' ? 'https' : 'http';

    const nameInput = h('input', {
      type: 'text',
      class: 'widget-inline-input wg-svc-in-name',
      placeholder: initial.port && COMMON_PORT_NAMES[initial.port]
        ? COMMON_PORT_NAMES[initial.port]
        : 'Service name (optional)',
      value: initial.name || '',
      'aria-label': 'Service name'
    });

    const schemeBtn = h('button', {
      type: 'button',
      class: 'wg-svc-scheme-btn',
      text: scheme,
      title: 'Toggle http / https',
      onclick: () => {
        scheme = scheme === 'http' ? 'https' : 'http';
        schemeBtn.textContent = scheme;
      }
    });

    const hostInput = h('input', {
      type: 'text',
      class: 'widget-inline-input wg-svc-in-host',
      placeholder: 'localhost',
      value: initial.host || '',
      'aria-label': 'Host'
    });

    const portInput = h('input', {
      type: 'text',
      inputmode: 'numeric',
      class: 'widget-inline-input wg-svc-in-port',
      placeholder: '3000',
      value: initial.port || '',
      'aria-label': 'Port'
    });

    const pathInput = h('input', {
      type: 'text',
      class: 'widget-inline-input wg-svc-in-path',
      placeholder: '/health (optional)',
      value: initial.path || '',
      'aria-label': 'Path'
    });

    function updateNamePlaceholder() {
      const p = portInput.value.trim();
      nameInput.placeholder = COMMON_PORT_NAMES[p] || 'Service name (optional)';
    }
    portInput.addEventListener('input', updateNamePlaceholder);

    function submit() {
      const { url, error } = buildServiceUrl({
        scheme,
        host: hostInput.value,
        port: portInput.value,
        path: pathInput.value
      });
      if (!url) {
        HB.dom.toast(error || 'Enter a valid host or port');
        return;
      }
      const typedName = nameInput.value.trim();
      const portKey = portInput.value.trim();
      const name = typedName || COMMON_PORT_NAMES[portKey] || url.replace(/^https?:\/\//i, '');
      onSubmit({ name, url });
    }

    function onKeyDown(e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        submit();
      } else if (e.key === 'Escape' && onCancel) {
        e.preventDefault();
        onCancel();
      }
    }

    [nameInput, hostInput, portInput, pathInput].forEach(el => {
      el.addEventListener('keydown', onKeyDown);
    });

    const formEl = h('div', { class: 'wg-svc-form' },
      h('div', { class: 'wg-svc-form-row' }, nameInput),
      h('div', { class: 'wg-svc-form-row wg-svc-form-endpoint' },
        schemeBtn,
        hostInput,
        h('span', { class: 'wg-svc-colon', text: ':' }),
        portInput
      ),
      h('div', { class: 'wg-svc-form-row wg-svc-form-foot' },
        pathInput,
        h('div', { class: 'wg-svc-form-btns' },
          onCancel ? h('button', { type: 'button', class: 'btn btn-sm', text: 'Cancel', onclick: onCancel }) : null,
          h('button', { type: 'button', class: 'btn btn-sm btn-primary', text: submitLabel, onclick: submit })
        )
      )
    );

    return { formEl, focus: () => nameInput.focus() };
  }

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
      let isAddOpen = false;
      let editingId = null;

      const services = Array.isArray(widget.config?.services) ? widget.config.services : DEFAULT_SERVICES;
      const refreshSec = typeof widget.config?.refreshSec === 'number' ? widget.config.refreshSec : 30;

      const statusMeta = h('span', { class: 'wg-svc-hint', text: 'Checking HTTP endpoints...' });
      const addToggleBtn = h('button', {
        type: 'button',
        class: 'btn btn-sm',
        text: '+ Add',
        title: 'Add a service',
        onclick: () => {
          isAddOpen = !isAddOpen;
          if (isAddOpen) editingId = null;
          renderAddSlot();
          renderList();
        }
      });

      const addSlot = h('div', { class: 'wg-svc-add-slot' });
      const list = h('div', { class: 'wg-svc-list' });
      const rows = new Map();

      function renderAddSlot() {
        clear(addSlot);
        addToggleBtn.textContent = isAddOpen ? 'Close' : '+ Add';
        addToggleBtn.classList.toggle('is-active', isAddOpen);
        if (!isAddOpen) return;
        const editor = createServiceEditorForm({
          submitLabel: 'Add',
          onSubmit: ({ name, url }) => {
            updateWidgetConfig(widget.id, cfg => {
              const base = Array.isArray(cfg.services) ? cfg.services : DEFAULT_SERVICES;
              cfg.services = [...base, { id: uid('svc'), name, url }];
            });
          },
          onCancel: () => {
            isAddOpen = false;
            renderAddSlot();
          }
        });
        addSlot.appendChild(editor.formEl);
        requestAnimationFrame(() => editor.focus());
      }

      function renderList() {
        clear(list);
        rows.clear();

        if (!services.length) {
          list.appendChild(h('p', { class: 'wg-svc-empty', text: 'No services yet. Click + Add to monitor a localhost port or LAN app.' }));
          return;
        }

        services.forEach(svc => {
          const safeUrl = normalizeServiceUrl(svc.url) || '#';

          if (editingId === svc.id) {
            const parts = parseServiceParts(safeUrl);
            const editor = createServiceEditorForm({
              initial: {
                name: svc.name || '',
                scheme: parts.scheme,
                host: parts.host === 'localhost' ? '' : parts.host,
                port: parts.port,
                path: parts.path
              },
              submitLabel: 'Save',
              onSubmit: ({ name, url }) => {
                editingId = null;
                updateWidgetConfig(widget.id, cfg => {
                  const base = Array.isArray(cfg.services) ? cfg.services : DEFAULT_SERVICES;
                  cfg.services = base.map(x => x.id === svc.id ? { ...x, name, url } : x);
                });
              },
              onCancel: () => {
                editingId = null;
                renderList();
              }
            });
            list.appendChild(h('div', { class: 'wg-svc-item is-editing' }, editor.formEl));
            requestAnimationFrame(() => editor.focus());
            return;
          }

          const dot = h('span', { class: 'wg-svc-dot is-checking' });
          const msEl = h('span', { class: 'wg-svc-ms', text: '…' });
          const badge = formatEndpointBadge(safeUrl);
          rows.set(svc.id, { svc, dot, msEl, safeUrl });

          list.appendChild(
            h('div', { class: 'wg-svc-item' },
              h('a', {
                class: 'wg-svc-row',
                href: safeUrl,
                target: '_blank',
                rel: 'noopener noreferrer',
                title: `${safeUrl} (HTTP reachability check)`
              },
                dot,
                h('span', { class: 'wg-svc-name', text: svc.name || badge }),
                badge && badge !== svc.name ? h('span', { class: 'wg-svc-endpoint', text: badge }) : null,
                msEl
              ),
              h('div', { class: 'wg-svc-item-actions' },
                h('button', {
                  type: 'button',
                  class: 'icon-btn',
                  title: 'Edit service',
                  'aria-label': 'Edit service',
                  text: '✎',
                  onclick: () => {
                    isAddOpen = false;
                    editingId = svc.id;
                    renderAddSlot();
                    renderList();
                    checkAll();
                  }
                }),
                h('button', {
                  type: 'button',
                  class: 'icon-btn',
                  title: 'Remove service',
                  'aria-label': 'Remove service',
                  text: '✕',
                  onclick: () => updateWidgetConfig(widget.id, cfg => {
                    const base = Array.isArray(cfg.services) ? cfg.services : DEFAULT_SERVICES;
                    cfg.services = base.filter(x => x.id !== svc.id);
                  })
                })
              )
            )
          );
        });
      }

      async function checkAll() {
        if (!rows.size) {
          statusMeta.textContent = services.length ? 'Editing...' : '0 services';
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
        h('div', { class: 'wg-svc-actions' },
          addToggleBtn,
          h('button', { type: 'button', class: 'btn btn-sm', text: 'Refresh', onclick: checkAll })
        )
      );

      renderAddSlot();
      renderList();
      bodyEl.append(bar, addSlot, list);
      checkAll();

      const timerId = refreshSec > 0 ? setInterval(checkAll, refreshSec * 1000) : null;
      return () => {
        alive = false;
        if (timerId) clearInterval(timerId);
      };
    },

    renderConfig(container, widget, onSave) {
      const current = Array.isArray(widget.config?.services) ? widget.config.services : DEFAULT_SERVICES;
      const currentRefresh = typeof widget.config?.refreshSec === 'number' ? widget.config.refreshSec : 30;

      const draft = current.map(s => {
        const parts = parseServiceParts(s.url);
        return {
          id: s.id || uid('svc'),
          name: s.name || '',
          scheme: parts.scheme,
          host: parts.host === 'localhost' ? '' : parts.host,
          port: parts.port,
          path: parts.path
        };
      });

      const refreshSelect = h('select', { class: 'form-control' },
        ...REFRESH_OPTIONS.map(opt => {
          const option = h('option', { value: String(opt.value), text: opt.label });
          if (opt.value === currentRefresh) option.selected = true;
          return option;
        })
      );

      const rowsWrap = h('div', { class: 'wg-svc-cfg-list' });

      function renderDraftRows() {
        clear(rowsWrap);
        if (!draft.length) {
          rowsWrap.appendChild(h('p', { class: 'status-text', text: 'No services configured.' }));
          return;
        }
        draft.forEach((item, idx) => {
          const nameIn = h('input', {
            type: 'text',
            class: 'form-control wg-svc-cfg-name',
            placeholder: 'Name',
            value: item.name,
            oninput: e => { item.name = e.target.value; }
          });

          const schemeSel = h('select', {
            class: 'form-control wg-svc-cfg-scheme',
            onchange: e => { item.scheme = e.target.value; }
          },
            h('option', { value: 'http', text: 'http' }),
            h('option', { value: 'https', text: 'https' })
          );
          schemeSel.value = item.scheme;

          const hostIn = h('input', {
            type: 'text',
            class: 'form-control wg-svc-cfg-host',
            placeholder: 'localhost',
            value: item.host,
            oninput: e => { item.host = e.target.value; }
          });

          const portIn = h('input', {
            type: 'text',
            inputmode: 'numeric',
            class: 'form-control wg-svc-cfg-port',
            placeholder: 'Port',
            value: item.port,
            oninput: e => { item.port = e.target.value; }
          });

          const pathIn = h('input', {
            type: 'text',
            class: 'form-control wg-svc-cfg-path',
            placeholder: '/path',
            value: item.path,
            oninput: e => { item.path = e.target.value; }
          });

          rowsWrap.appendChild(
            h('div', { class: 'wg-svc-cfg-row' },
              h('div', { class: 'wg-svc-cfg-line' },
                nameIn,
                h('div', { class: 'wg-svc-cfg-btns' },
                  h('button', {
                    type: 'button',
                    class: 'icon-btn',
                    title: 'Move up',
                    disabled: idx === 0,
                    text: '↑',
                    onclick: () => {
                      if (idx === 0) return;
                      [draft[idx - 1], draft[idx]] = [draft[idx], draft[idx - 1]];
                      renderDraftRows();
                    }
                  }),
                  h('button', {
                    type: 'button',
                    class: 'icon-btn',
                    title: 'Move down',
                    disabled: idx === draft.length - 1,
                    text: '↓',
                    onclick: () => {
                      if (idx >= draft.length - 1) return;
                      [draft[idx + 1], draft[idx]] = [draft[idx], draft[idx + 1]];
                      renderDraftRows();
                    }
                  }),
                  h('button', {
                    type: 'button',
                    class: 'icon-btn',
                    title: 'Remove service',
                    text: '✕',
                    onclick: () => {
                      draft.splice(idx, 1);
                      renderDraftRows();
                    }
                  })
                )
              ),
              h('div', { class: 'wg-svc-cfg-line wg-svc-cfg-endpoint' },
                schemeSel,
                hostIn,
                portIn,
                pathIn
              )
            )
          );
        });
      }

      renderDraftRows();

      container.append(
        h('div', { class: 'form-group' },
          h('label', { text: 'Refresh Interval' }),
          refreshSelect
        ),
        h('div', { class: 'form-group' },
          h('div', { class: 'wg-svc-cfg-head' },
            h('label', { text: 'HTTP/HTTPS Services' }),
            h('button', {
              type: 'button',
              class: 'btn btn-sm',
              text: '+ Add Service',
              onclick: () => {
                draft.push({ id: uid('svc'), name: '', scheme: 'http', host: '', port: '', path: '' });
                renderDraftRows();
              }
            })
          ),
          rowsWrap
        ),
        h('p', { class: 'status-text', text: 'Uses browser fetch (no-cors) to check HTTP/HTTPS servers. Leave Host blank for localhost. Non-HTTP TCP ports (e.g. Postgres 5432) cannot be probed directly by a browser.' })
      );

      return () => {
        const parsed = draft
          .map(item => {
            const { url } = buildServiceUrl({
              scheme: item.scheme,
              host: item.host,
              port: item.port,
              path: item.path
            });
            if (!url) return null;
            const portKey = String(item.port || '').trim();
            const name = item.name.trim() || COMMON_PORT_NAMES[portKey] || url.replace(/^https?:\/\//i, '');
            return { id: item.id || uid('svc'), name, url };
          })
          .filter(Boolean);
        onSave({
          services: parsed,
          refreshSec: Number(refreshSelect.value)
        });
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
