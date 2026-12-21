/*
 * widgets/devTools.js — 5 offline developer workspace widgets:
 *   url-inspector  (URL & Query Params Inspector)
 *   http-lookup    (HTTP Status, Header & MIME Quick Lookup)
 *   config-convert (JSON <-> YAML <-> .env Converter)
 *   dev-checklists (Reusable Resettable Dev Checklists)
 *   payload-pad    (Multi-Tab Payload Scratchpad)
 */
(function () {
  const HB = (window.HB = window.HB || {});
  const { h, clear, uid, copyText, toast } = HB.dom;

  function updateWidgetConfig(widgetId, patchFn, { silent = false } = {}) {
    HB.store.update(s => {
      const target = (s.widgets || []).find(w => w.id === widgetId);
      if (!target) return;
      const next = { ...(target.config || {}) };
      patchFn(next);
      target.config = next;
    }, silent ? [] : ['widgets']);
  }

  /* =====================================================================
   * 1. URL & Query Params Inspector
   * ===================================================================== */
  function parseFlexibleUrl(raw) {
    const trimmed = String(raw || '').trim();
    if (!trimmed) return { mode: 'empty', base: '', hash: '', params: [] };

    // Pure query string: "?a=1&b=2" or "a=1&b=2" (no slashes/dots before "=")
    if (trimmed.startsWith('?') || (/^[^/:?#\s]+=/.test(trimmed) && !trimmed.includes('://'))) {
      const q = trimmed.startsWith('?') ? trimmed.slice(1) : trimmed;
      const [queryPart, ...hashRest] = q.split('#');
      const sp = new URLSearchParams(queryPart);
      return {
        mode: 'query',
        base: '',
        hash: hashRest.length ? `#${hashRest.join('#')}` : '',
        params: [...sp.entries()]
      };
    }

    const hadScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed);
    const candidate = hadScheme ? trimmed : `https://${trimmed}`;
    try {
      const u = new URL(candidate);
      const base = hadScheme
        ? `${u.origin}${u.pathname}`
        : `${u.host}${u.pathname}`;
      return {
        mode: hadScheme ? 'full' : 'schemeless',
        base,
        hash: u.hash || '',
        params: [...u.searchParams.entries()]
      };
    } catch {
      return { mode: 'invalid', base: trimmed, hash: '', params: [] };
    }
  }

  function buildFlexibleUrl(parsed) {
    if (!parsed || parsed.mode === 'empty' || parsed.mode === 'invalid') return '';
    const sp = new URLSearchParams();
    parsed.params.forEach(([k, v]) => {
      if (k !== '' || v !== '') sp.append(k, v);
    });
    const qs = sp.toString();
    const qPrefix = qs ? `?${qs}` : '';
    if (parsed.mode === 'query') return `${qPrefix}${parsed.hash || ''}`;
    return `${parsed.base}${qPrefix}${parsed.hash || ''}`;
  }

  HB.widgets.register({
    type: 'url-inspector',
    title: 'URL & Query Inspector',
    description: 'Paste any URL to view, edit, or add query parameters and copy the rebuilt URL.',
    icon: 'tool-codec',
    category: 'Developer',
    allowMultiple: true,
    defaultSize: { w: 6, h: 4 },
    minSize: { w: 4, h: 3 },
    maxSize: { w: 10, h: 6 },
    presets: [
      { label: '4×3', w: 4, h: 3 },
      { label: '6×4', w: 6, h: 4 },
      { label: '8×5', w: 8, h: 5 }
    ],

    getHeader() {
      return { title: 'URL Inspector' };
    },

    render(bodyEl) {
      clear(bodyEl);
      let current = { mode: 'empty', base: '', hash: '', params: [] };

      const urlInput = h('input', {
        type: 'text',
        class: 'widget-inline-input wg-mono-input',
        placeholder: 'https://api.example.com/v1/items?page=2&sort=desc#top',
        'aria-label': 'URL to inspect'
      });

      const metaEl = h('div', { class: 'wg-url-meta', text: 'Paste a URL or query string above.' });
      const rowsEl = h('div', { class: 'wg-url-rows' });
      const countEl = h('span', { class: 'wg-muted-count', text: '0 params' });

      function syncUrlInputFromModel() {
        const rebuilt = buildFlexibleUrl(current);
        if (rebuilt) urlInput.value = rebuilt;
        updateMeta();
      }

      function updateMeta() {
        if (current.mode === 'empty') {
          metaEl.textContent = 'Paste a URL or query string above.';
          metaEl.classList.remove('is-error');
        } else if (current.mode === 'invalid') {
          metaEl.textContent = 'Invalid URL syntax';
          metaEl.classList.add('is-error');
        } else {
          metaEl.classList.remove('is-error');
          const parts = [];
          if (current.base) parts.push(current.base);
          if (current.hash) parts.push(current.hash);
          metaEl.textContent = parts.length ? parts.join(' ') : 'Query-only mode';
        }
        const n = current.params.length;
        countEl.textContent = `${n} ${n === 1 ? 'param' : 'params'}`;
      }

      function renderRows() {
        clear(rowsEl);
        if (!current.params.length) {
          rowsEl.appendChild(h('div', { class: 'widget-empty-compact', text: 'No query parameters. Click "+ Param" to add one.' }));
          return;
        }
        current.params.forEach((pair, idx) => {
          const keyIn = h('input', {
            type: 'text',
            class: 'widget-inline-input wg-url-key',
            placeholder: 'key',
            value: pair[0],
            'aria-label': 'Parameter key'
          });
          const valIn = h('input', {
            type: 'text',
            class: 'widget-inline-input wg-url-val',
            placeholder: 'value',
            value: pair[1],
            'aria-label': 'Parameter value'
          });

          keyIn.addEventListener('input', () => {
            current.params[idx][0] = keyIn.value;
            syncUrlInputFromModel();
          });
          valIn.addEventListener('input', () => {
            current.params[idx][1] = valIn.value;
            syncUrlInputFromModel();
          });

          const delBtn = h('button', {
            type: 'button',
            class: 'icon-btn',
            title: 'Remove parameter',
            text: '✕',
            onclick: () => {
              current.params.splice(idx, 1);
              syncUrlInputFromModel();
              renderRows();
            }
          });

          rowsEl.appendChild(h('div', { class: 'wg-url-row' }, keyIn, valIn, delBtn));
        });
      }

      urlInput.addEventListener('input', () => {
        current = parseFlexibleUrl(urlInput.value);
        updateMeta();
        renderRows();
      });

      const addParamBtn = h('button', {
        type: 'button',
        class: 'btn btn-sm',
        text: '+ Param',
        onclick: () => {
          if (current.mode === 'empty' || current.mode === 'invalid') {
            current = { mode: 'query', base: '', hash: '', params: [] };
          }
          current.params.push(['', '']);
          updateMeta();
          renderRows();
          const lastKey = rowsEl.querySelector('.wg-url-row:last-child .wg-url-key');
          if (lastKey) lastKey.focus();
        }
      });

      const copyUrlBtn = h('button', {
        type: 'button',
        class: 'btn btn-sm btn-primary',
        text: 'Copy URL',
        onclick: () => {
          const val = urlInput.value.trim();
          if (!val) { toast('Nothing to copy yet'); return; }
          copyText(val, 'Copied URL');
        }
      });

      const copyJsonBtn = h('button', {
        type: 'button',
        class: 'btn btn-sm',
        text: 'JSON',
        title: 'Copy query parameters as JSON',
        onclick: () => {
          if (!current.params.length) { toast('No parameters to copy'); return; }
          const obj = {};
          current.params.forEach(([k, v]) => {
            if (!k) return;
            if (Object.prototype.hasOwnProperty.call(obj, k)) {
              obj[k] = Array.isArray(obj[k]) ? [...obj[k], v] : [obj[k], v];
            } else {
              obj[k] = v;
            }
          });
          copyText(JSON.stringify(obj, null, 2), 'Copied params as JSON');
        }
      });

      const clearBtn = h('button', {
        type: 'button',
        class: 'icon-btn',
        title: 'Clear URL',
        text: '✕',
        onclick: () => {
          urlInput.value = '';
          current = parseFlexibleUrl('');
          updateMeta();
          renderRows();
          urlInput.focus();
        }
      });

      const topBar = h('div', { class: 'widget-inline-form wg-url-top' }, urlInput, clearBtn);
      const footBar = h('div', { class: 'wg-url-foot' },
        addParamBtn,
        countEl,
        h('div', { class: 'wg-url-actions' }, copyJsonBtn, copyUrlBtn)
      );

      bodyEl.append(topBar, metaEl, rowsEl, footBar);
      renderRows();
    }
  });

  /* =====================================================================
   * 2. HTTP Status, Header & MIME Quick Lookup
   * ===================================================================== */
  const HTTP_ITEMS = [
    // Status codes
    { kind: 'status', code: '100', title: 'Continue', desc: 'Initial request headers received; client may send body.' },
    { kind: 'status', code: '101', title: 'Switching Protocols', desc: 'Upgrading connection (e.g., HTTP to WebSocket).' },
    { kind: 'status', code: '200', title: 'OK', desc: 'Request succeeded.' },
    { kind: 'status', code: '201', title: 'Created', desc: 'New resource created; check Location header.' },
    { kind: 'status', code: '202', title: 'Accepted', desc: 'Accepted for asynchronous processing.' },
    { kind: 'status', code: '204', title: 'No Content', desc: 'Success with no response body (DELETE, PUT).' },
    { kind: 'status', code: '206', title: 'Partial Content', desc: 'Range request fulfilled with partial payload.' },
    { kind: 'status', code: '301', title: 'Moved Permanently', desc: 'Permanent redirect; method may change to GET.' },
    { kind: 'status', code: '302', title: 'Found', desc: 'Temporary redirect; browsers often switch POST to GET.' },
    { kind: 'status', code: '304', title: 'Not Modified', desc: 'Cached version is still fresh (ETag / If-Modified-Since).' },
    { kind: 'status', code: '307', title: 'Temporary Redirect', desc: 'Temporary redirect preserving HTTP method & body.' },
    { kind: 'status', code: '308', title: 'Permanent Redirect', desc: 'Permanent redirect preserving HTTP method & body.' },
    { kind: 'status', code: '400', title: 'Bad Request', desc: 'Malformed syntax or invalid client parameters.' },
    { kind: 'status', code: '401', title: 'Unauthorized', desc: 'Missing or invalid authentication credentials.' },
    { kind: 'status', code: '403', title: 'Forbidden', desc: 'Authenticated, but lacks permission for this resource.' },
    { kind: 'status', code: '404', title: 'Not Found', desc: 'Target resource does not exist.' },
    { kind: 'status', code: '405', title: 'Method Not Allowed', desc: 'HTTP verb unsupported on this route; see Allow header.' },
    { kind: 'status', code: '408', title: 'Request Timeout', desc: 'Server timed out waiting for the client request.' },
    { kind: 'status', code: '409', title: 'Conflict', desc: 'State conflict (duplicate key, version mismatch).' },
    { kind: 'status', code: '410', title: 'Gone', desc: 'Resource permanently deleted and will not return.' },
    { kind: 'status', code: '413', title: 'Content Too Large', desc: 'Payload exceeds server size limit.' },
    { kind: 'status', code: '415', title: 'Unsupported Media Type', desc: 'Content-Type format is not supported by endpoint.' },
    { kind: 'status', code: '418', title: "I'm a teapot", desc: 'RFC 2324 Easter egg; refuses to brew coffee.' },
    { kind: 'status', code: '422', title: 'Unprocessable Content', desc: 'Valid syntax (e.g. JSON), but semantic/validation errors.' },
    { kind: 'status', code: '429', title: 'Too Many Requests', desc: 'Rate limit exceeded; check Retry-After header.' },
    { kind: 'status', code: '451', title: 'Unavailable For Legal Reasons', desc: 'Blocked due to legal demand or censorship.' },
    { kind: 'status', code: '500', title: 'Internal Server Error', desc: 'Unhandled server-side exception.' },
    { kind: 'status', code: '501', title: 'Not Implemented', desc: 'Server does not support the requested functionality.' },
    { kind: 'status', code: '502', title: 'Bad Gateway', desc: 'Upstream proxy/gateway received an invalid response.' },
    { kind: 'status', code: '503', title: 'Service Unavailable', desc: 'Server overloaded or in maintenance; retry later.' },
    { kind: 'status', code: '504', title: 'Gateway Timeout', desc: 'Upstream server did not respond in time.' },

    // Common headers
    { kind: 'header', code: 'Cache-Control', title: 'no-store | max-age=3600, public', desc: 'Directives for browser and CDN caching behavior.' },
    { kind: 'header', code: 'Authorization', title: 'Bearer <token>', desc: 'Credentials to authenticate a user agent with a server.' },
    { kind: 'header', code: 'Content-Type', title: 'application/json; charset=utf-8', desc: 'Media type of the request or response body.' },
    { kind: 'header', code: 'Accept', title: 'application/json, text/plain', desc: 'Content types the client can process.' },
    { kind: 'header', code: 'ETag', title: 'W/"abc123"', desc: 'Validator token for conditional caching (If-None-Match).' },
    { kind: 'header', code: 'If-None-Match', title: '"abc123"', desc: 'Conditional request header; returns 304 if ETag matches.' },
    { kind: 'header', code: 'Access-Control-Allow-Origin', title: '* | https://app.example.com', desc: 'CORS: specifies which origin may read the response.' },
    { kind: 'header', code: 'Access-Control-Allow-Methods', title: 'GET, POST, PUT, DELETE, OPTIONS', desc: 'CORS: allowed HTTP methods on preflight.' },
    { kind: 'header', code: 'Access-Control-Allow-Headers', title: 'Authorization, Content-Type', desc: 'CORS: allowed request headers on preflight.' },
    { kind: 'header', code: 'Access-Control-Allow-Credentials', title: 'true', desc: 'CORS: allows cookies/auth headers (requires explicit origin).' },
    { kind: 'header', code: 'Strict-Transport-Security', title: 'max-age=31536000; includeSubDomains', desc: 'HSTS: forces HTTPS connections for the domain.' },
    { kind: 'header', code: 'Content-Security-Policy', title: "default-src 'self'", desc: 'Restricts scripts, styles, frames, and connect origins.' },
    { kind: 'header', code: 'Set-Cookie', title: 'sid=x; HttpOnly; Secure; SameSite=Lax', desc: 'Sends a cookie from server to browser.' },
    { kind: 'header', code: 'X-Forwarded-For', title: 'client, proxy1, proxy2', desc: 'Originating client IP chain behind reverse proxies.' },
    { kind: 'header', code: 'Location', title: 'https://example.com/new', desc: 'Redirect target URL (3xx) or newly created resource (201).' },
    { kind: 'header', code: 'Retry-After', title: '120', desc: 'Seconds or HTTP-date to wait before retrying (429/503).' },
    { kind: 'header', code: 'Content-Encoding', title: 'br | gzip | zstd', desc: 'Compression algorithm applied to the response payload.' },
    { kind: 'header', code: 'Vary', title: 'Accept-Encoding, Origin', desc: 'Headers that determine cache key variants.' },

    // MIME types
    { kind: 'mime', code: 'application/json', title: '.json', desc: 'JSON structured data.' },
    { kind: 'mime', code: 'text/html', title: '.html .htm', desc: 'HTML document.' },
    { kind: 'mime', code: 'text/css', title: '.css', desc: 'Cascading Style Sheets.' },
    { kind: 'mime', code: 'application/javascript', title: '.js .mjs', desc: 'JavaScript source module or script.' },
    { kind: 'mime', code: 'text/plain', title: '.txt .log', desc: 'Unformatted plain text.' },
    { kind: 'mime', code: 'application/xml', title: '.xml', desc: 'XML document.' },
    { kind: 'mime', code: 'multipart/form-data', title: 'file uploads', desc: 'HTML forms containing binary file uploads.' },
    { kind: 'mime', code: 'application/x-www-form-urlencoded', title: 'form POST', desc: 'URL-encoded key=value form submissions.' },
    { kind: 'mime', code: 'application/octet-stream', title: '.bin', desc: 'Arbitrary binary download.' },
    { kind: 'mime', code: 'application/pdf', title: '.pdf', desc: 'Portable Document Format.' },
    { kind: 'mime', code: 'image/svg+xml', title: '.svg', desc: 'Scalable Vector Graphics.' },
    { kind: 'mime', code: 'image/png', title: '.png', desc: 'Lossless raster image.' },
    { kind: 'mime', code: 'image/webp', title: '.webp', desc: 'Modern web raster image format.' },
    { kind: 'mime', code: 'font/woff2', title: '.woff2', desc: 'Web Open Font Format 2.' },
    { kind: 'mime', code: 'text/event-stream', title: 'SSE', desc: 'Server-Sent Events streaming response.' },
    { kind: 'mime', code: 'application/wasm', title: '.wasm', desc: 'WebAssembly binary module.' }
  ];

  function statusClass(code) {
    const first = String(code)[0];
    if (first === '2') return 'is-2xx';
    if (first === '3') return 'is-3xx';
    if (first === '4') return 'is-4xx';
    if (first === '5') return 'is-5xx';
    return 'is-1xx';
  }

  HB.widgets.register({
    type: 'http-lookup',
    title: 'HTTP & MIME Lookup',
    description: 'Instant offline search for HTTP status codes, common headers, and MIME types.',
    icon: 'search',
    category: 'Developer',
    allowMultiple: true,
    defaultSize: { w: 4, h: 4 },
    minSize: { w: 3, h: 3 },
    maxSize: { w: 8, h: 6 },
    presets: [
      { label: '4×3', w: 4, h: 3 },
      { label: '4×4', w: 4, h: 4 },
      { label: '6×4', w: 6, h: 4 }
    ],

    getHeader() {
      return { title: 'HTTP Lookup' };
    },

    render(bodyEl) {
      clear(bodyEl);
      let activeKind = 'all';

      const searchIn = h('input', {
        type: 'text',
        class: 'widget-inline-input',
        placeholder: 'Search 422, cors, cache, json, timeout...',
        'aria-label': 'Search HTTP reference'
      });

      const pillsWrap = h('div', { class: 'wg-pill-row' });
      const listEl = h('div', { class: 'wg-http-list' });

      const FILTERS = [
        { id: 'all', label: 'All' },
        { id: 'status', label: 'Status' },
        { id: 'header', label: 'Headers' },
        { id: 'mime', label: 'MIME' }
      ];

      function renderPills() {
        clear(pillsWrap);
        FILTERS.forEach(f => {
          pillsWrap.appendChild(
            h('button', {
              type: 'button',
              class: `wg-pill${activeKind === f.id ? ' active' : ''}`,
              text: f.label,
              onclick: () => {
                activeKind = f.id;
                renderPills();
                renderList();
              }
            })
          );
        });
      }

      function renderList() {
        clear(listEl);
        const q = searchIn.value.trim().toLowerCase();
        const matches = HTTP_ITEMS.filter(item => {
          if (activeKind !== 'all' && item.kind !== activeKind) return false;
          if (!q) return true;
          return (
            item.code.toLowerCase().includes(q) ||
            item.title.toLowerCase().includes(q) ||
            item.desc.toLowerCase().includes(q)
          );
        });

        if (!matches.length) {
          listEl.appendChild(h('div', { class: 'widget-empty-compact', text: `No matches for "${searchIn.value.trim()}".` }));
          return;
        }

        matches.slice(0, 40).forEach(item => {
          const badgeCls = item.kind === 'status'
            ? `wg-http-badge ${statusClass(item.code)}`
            : `wg-http-badge is-${item.kind}`;
          const copyVal = item.kind === 'status' ? `${item.code} ${item.title}` : item.code;

          listEl.appendChild(
            h('button', {
              type: 'button',
              class: 'wg-http-row',
              title: `Click to copy "${copyVal}"`,
              onclick: () => copyText(copyVal, `Copied "${copyVal}"`)
            },
              h('div', { class: 'wg-http-head' },
                h('span', { class: badgeCls, text: item.code }),
                h('span', { class: 'wg-http-title', text: item.title })
              ),
              h('div', { class: 'wg-http-desc', text: item.desc })
            )
          );
        });
      }

      searchIn.addEventListener('input', renderList);
      bodyEl.append(
        h('div', { class: 'widget-inline-form wg-http-search' }, searchIn),
        pillsWrap,
        listEl
      );
      renderPills();
      renderList();
    }
  });

  /* =====================================================================
   * 3. JSON <-> YAML <-> .env Converter
   * ===================================================================== */
  function parseYamlScalar(raw) {
    const s = raw.trim();
    if (!s || s === 'null' || s === '~') return null;
    if (s === 'true') return true;
    if (s === 'false') return false;
    if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
      if (s.startsWith('"')) {
        try { return JSON.parse(s); } catch { return s.slice(1, -1); }
      }
      return s.slice(1, -1).replace(/''/g, "'");
    }
    if ((s.startsWith('[') && s.endsWith(']')) || (s.startsWith('{') && s.endsWith('}'))) {
      try { return JSON.parse(s); } catch {
        if (s.startsWith('[') && s.endsWith(']')) {
          const inner = s.slice(1, -1).trim();
          return inner ? inner.split(',').map(parseYamlScalar) : [];
        }
      }
    }
    if (/^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(s)) return Number(s);
    return s;
  }

  function stripYamlComment(line) {
    let quote = null;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (quote) {
        if (ch === '\\' && quote === '"') { i++; continue; }
        if (ch === quote) quote = null;
      } else {
        if (ch === '"' || ch === "'") quote = ch;
        else if (ch === '#' && (i === 0 || /\s/.test(line[i - 1]))) return line.slice(0, i);
      }
    }
    return line;
  }

  function splitYamlKeyValue(text) {
    let quote = null;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (quote) {
        if (ch === '\\' && quote === '"') { i++; continue; }
        if (ch === quote) quote = null;
      } else {
        if (ch === '"' || ch === "'") quote = ch;
        else if (ch === ':' && (i === text.length - 1 || /\s/.test(text[i + 1]))) {
          const rawKey = text.slice(0, i).trim();
          const key = (rawKey.startsWith('"') && rawKey.endsWith('"')) || (rawKey.startsWith("'") && rawKey.endsWith("'"))
            ? rawKey.slice(1, -1)
            : rawKey;
          return { key, val: text.slice(i + 1).trim() };
        }
      }
    }
    return null;
  }

  function parseYaml(src) {
    const rawLines = src.replace(/\r\n/g, '\n').split('\n');
    const lines = [];
    for (const rawLine of rawLines) {
      const cleaned = stripYamlComment(rawLine).replace(/\s+$/, '');
      if (!cleaned.trim() || cleaned.trim() === '---' || cleaned.trim() === '...') continue;
      const indent = cleaned.match(/^ */)[0].length;
      lines.push({ indent, text: cleaned.slice(indent) });
    }
    if (!lines.length) return {};

    function parseBlock(idx, minIndent) {
      if (idx >= lines.length) return { value: null, next: idx };
      const isSeq = lines[idx].text.startsWith('- ') || lines[idx].text === '-';

      if (isSeq) {
        const arr = [];
        const baseIndent = lines[idx].indent;
        while (idx < lines.length && lines[idx].indent === baseIndent && (lines[idx].text.startsWith('- ') || lines[idx].text === '-')) {
          const rest = lines[idx].text === '-' ? '' : lines[idx].text.slice(2).trim();
          idx++;
          if (!rest) {
            if (idx < lines.length && lines[idx].indent > baseIndent) {
              const nested = parseBlock(idx, lines[idx].indent);
              arr.push(nested.value);
              idx = nested.next;
            } else {
              arr.push(null);
            }
          } else {
            const kv = splitYamlKeyValue(rest);
            if (kv) {
              const itemObj = {};
              if (kv.val === '') {
                if (idx < lines.length && lines[idx].indent > baseIndent) {
                  const nested = parseBlock(idx, lines[idx].indent);
                  itemObj[kv.key] = nested.value;
                  idx = nested.next;
                } else {
                  itemObj[kv.key] = null;
                }
              } else {
                itemObj[kv.key] = parseYamlScalar(kv.val);
              }
              if (idx < lines.length && lines[idx].indent > baseIndent) {
                const more = parseBlock(idx, lines[idx].indent);
                if (more.value && typeof more.value === 'object' && !Array.isArray(more.value)) {
                  Object.assign(itemObj, more.value);
                }
                idx = more.next;
              }
              arr.push(itemObj);
            } else {
              arr.push(parseYamlScalar(rest));
            }
          }
        }
        return { value: arr, next: idx };
      }

      const obj = {};
      const baseIndent = lines[idx].indent;
      while (idx < lines.length && lines[idx].indent >= minIndent) {
        if (lines[idx].indent !== baseIndent) break;
        const kv = splitYamlKeyValue(lines[idx].text);
        if (!kv) throw new Error(`Invalid YAML line: "${lines[idx].text}"`);
        idx++;
        if (kv.val === '') {
          if (idx < lines.length && lines[idx].indent > baseIndent) {
            const nested = parseBlock(idx, lines[idx].indent);
            obj[kv.key] = nested.value;
            idx = nested.next;
          } else {
            obj[kv.key] = null;
          }
        } else {
          obj[kv.key] = parseYamlScalar(kv.val);
        }
      }
      return { value: obj, next: idx };
    }

    return parseBlock(0, lines[0].indent).value;
  }

  function formatYamlScalar(val) {
    if (val === null || val === undefined) return 'null';
    if (typeof val === 'boolean' || typeof val === 'number') return String(val);
    const s = String(val);
    if (
      s === '' ||
      /^(true|false|null|~|-?\d+(\.\d+)?)$/i.test(s) ||
      /[:#\n\r\t]|^\s|\s$|^[-?[\]{},&*!|>'"%@`]/.test(s)
    ) {
      return JSON.stringify(s);
    }
    return s;
  }

  function toYaml(val, indent = 0) {
    const pad = '  '.repeat(indent);
    if (val === null || typeof val !== 'object') return formatYamlScalar(val);
    if (Array.isArray(val)) {
      if (!val.length) return '[]';
      return val.map(item => {
        if (item !== null && typeof item === 'object') {
          if (Array.isArray(item)) {
            return `${pad}-\n${toYaml(item, indent + 1)}`;
          }
          const entries = Object.entries(item);
          if (!entries.length) return `${pad}- {}`;
          const [firstK, firstV] = entries[0];
          const firstKey = /[:#\s]/.test(firstK) ? JSON.stringify(firstK) : firstK;
          let head;
          if (firstV !== null && typeof firstV === 'object') {
            head = `${pad}- ${firstKey}:\n${toYaml(firstV, indent + 2)}`;
          } else {
            head = `${pad}- ${firstKey}: ${formatYamlScalar(firstV)}`;
          }
          const rest = entries.slice(1).map(([k, v]) => {
            const safeK = /[:#\s]/.test(k) ? JSON.stringify(k) : k;
            if (v !== null && typeof v === 'object') {
              const empty = Array.isArray(v) ? !v.length : !Object.keys(v).length;
              return empty
                ? `${pad}  ${safeK}: ${Array.isArray(v) ? '[]' : '{}'}`
                : `${pad}  ${safeK}:\n${toYaml(v, indent + 2)}`;
            }
            return `${pad}  ${safeK}: ${formatYamlScalar(v)}`;
          });
          return [head, ...rest].join('\n');
        }
        return `${pad}- ${formatYamlScalar(item)}`;
      }).join('\n');
    }

    const entries = Object.entries(val);
    if (!entries.length) return '{}';
    return entries.map(([k, v]) => {
      const safeK = /[:#\s]/.test(k) ? JSON.stringify(k) : k;
      if (v !== null && typeof v === 'object') {
        const empty = Array.isArray(v) ? !v.length : !Object.keys(v).length;
        if (empty) return `${pad}${safeK}: ${Array.isArray(v) ? '[]' : '{}'}`;
        return `${pad}${safeK}:\n${toYaml(v, indent + 1)}`;
      }
      return `${pad}${safeK}: ${formatYamlScalar(v)}`;
    }).join('\n');
  }

  function parseEnv(src) {
    const out = {};
    const lines = src.replace(/\r\n/g, '\n').split('\n');
    for (const rawLine of lines) {
      const trimmed = rawLine.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const cleaned = trimmed.replace(/^export\s+/, '');
      const eq = cleaned.indexOf('=');
      if (eq <= 0) throw new Error(`Invalid .env line: "${trimmed}"`);
      const key = cleaned.slice(0, eq).trim();
      let val = cleaned.slice(eq + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        if (val.startsWith('"')) {
          val = val.slice(1, -1).replace(/\\n/g, '\n').replace(/\\"/g, '"').replace(/\\\\/g, '\\');
        } else {
          val = val.slice(1, -1);
        }
      } else {
        const hashIdx = val.indexOf(' #');
        if (hashIdx !== -1) val = val.slice(0, hashIdx).trim();
      }
      out[key] = val;
    }
    return out;
  }

  function flattenToEnv(val, prefix = '', acc = []) {
    if (val === null || val === undefined) {
      if (prefix) acc.push([prefix, '']);
      return acc;
    }
    if (typeof val !== 'object') {
      acc.push([prefix || 'VALUE', String(val)]);
      return acc;
    }
    if (Array.isArray(val)) {
      const allPrim = val.every(x => x === null || typeof x !== 'object');
      if (allPrim && prefix) {
        acc.push([prefix, val.map(x => (x == null ? '' : String(x))).join(',')]);
      } else {
        val.forEach((item, i) => flattenToEnv(item, prefix ? `${prefix}_${i}` : String(i), acc));
      }
      return acc;
    }
    Object.entries(val).forEach(([k, v]) => {
      const seg = k.replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_|_$/g, '').toUpperCase();
      const nextKey = prefix ? `${prefix}_${seg}` : seg;
      flattenToEnv(v, nextKey, acc);
    });
    return acc;
  }

  function toEnv(val) {
    const pairs = flattenToEnv(val);
    return pairs.map(([k, v]) => {
      const needsQuote = /[\s#"'\n\r]/.test(v);
      const formatted = needsQuote
        ? `"${v.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n')}"`
        : v;
      return `${k}=${formatted}`;
    }).join('\n');
  }

  function convertConfig(raw, fromFmt, toFmt) {
    const trimmed = raw.trim();
    if (!trimmed) return '';
    let parsed;
    if (fromFmt === 'json') parsed = JSON.parse(trimmed);
    else if (fromFmt === 'yaml') parsed = parseYaml(trimmed);
    else parsed = parseEnv(trimmed);

    if (toFmt === 'json') return JSON.stringify(parsed, null, 2);
    if (toFmt === 'yaml') return toYaml(parsed);
    return toEnv(parsed);
  }

  const FORMAT_PLACEHOLDERS = {
    json: '{\n  "port": 3000,\n  "db": { "host": "localhost" }\n}',
    yaml: 'port: 3000\ndb:\n  host: localhost',
    env: 'PORT=3000\nDB_HOST=localhost'
  };

  HB.widgets.register({
    type: 'config-convert',
    title: 'JSON / YAML / .env',
    description: 'Offline paste-and-convert tile for JSON, YAML, and .env config files.',
    icon: 'tool-converter',
    category: 'Developer',
    allowMultiple: true,
    defaultSize: { w: 6, h: 4 },
    minSize: { w: 4, h: 3 },
    maxSize: { w: 12, h: 7 },
    presets: [
      { label: '6×4', w: 6, h: 4 },
      { label: '8×5', w: 8, h: 5 },
      { label: '12×6', w: 12, h: 6 }
    ],

    getHeader() {
      return { title: 'Config Converter' };
    },

    render(bodyEl) {
      clear(bodyEl);

      const makeFmtSelect = (initial, ariaLabel) => h('select', { class: 'widget-note-select wg-fmt-sel', 'aria-label': ariaLabel },
        h('option', { value: 'json', text: 'JSON', selected: initial === 'json' }),
        h('option', { value: 'yaml', text: 'YAML', selected: initial === 'yaml' }),
        h('option', { value: 'env', text: '.env', selected: initial === 'env' })
      );

      const fromSel = makeFmtSelect('json', 'Source format');
      const toSel = makeFmtSelect('yaml', 'Target format');

      const inArea = h('textarea', {
        class: 'widget-note-area wg-code-area',
        placeholder: FORMAT_PLACEHOLDERS.json,
        spellcheck: 'false',
        'aria-label': 'Source config'
      });
      const outArea = h('textarea', {
        class: 'widget-note-area wg-code-area wg-code-out',
        readonly: true,
        placeholder: 'Converted output...',
        spellcheck: 'false',
        'aria-label': 'Converted config'
      });

      function runConvert() {
        const raw = inArea.value;
        inArea.placeholder = FORMAT_PLACEHOLDERS[fromSel.value] || '';
        if (!raw.trim()) {
          outArea.value = '';
          outArea.classList.remove('is-error');
          return;
        }
        try {
          outArea.value = convertConfig(raw, fromSel.value, toSel.value);
          outArea.classList.remove('is-error');
        } catch (err) {
          outArea.value = `Error: ${err.message}`;
          outArea.classList.add('is-error');
        }
      }

      const swapBtn = h('button', {
        type: 'button',
        class: 'btn btn-sm',
        text: '⇄',
        title: 'Swap formats and move output to input',
        onclick: () => {
          const prevFrom = fromSel.value;
          fromSel.value = toSel.value;
          toSel.value = prevFrom;
          if (outArea.value && !outArea.classList.contains('is-error')) {
            inArea.value = outArea.value;
          }
          runConvert();
        }
      });

      const copyBtn = h('button', {
        type: 'button',
        class: 'btn btn-sm btn-primary',
        text: 'Copy',
        onclick: () => {
          if (!outArea.value || outArea.classList.contains('is-error')) {
            toast('Nothing valid to copy');
            return;
          }
          copyText(outArea.value, `Copied ${toSel.value.toUpperCase()}`);
        }
      });

      fromSel.onchange = runConvert;
      toSel.onchange = runConvert;
      inArea.addEventListener('input', runConvert);

      const bar = h('div', { class: 'wg-fmt-bar' }, fromSel, swapBtn, toSel, copyBtn);
      const split = h('div', { class: 'wg-fmt-split' }, inArea, outArea);

      bodyEl.append(bar, split);
    }
  });

  /* =====================================================================
   * 4. Reusable Dev Checklists
   * ===================================================================== */
  function defaultChecklists() {
    return [
      {
        id: 'tpl-pr',
        name: 'PR Review',
        items: [
          { id: 'pr-1', text: 'Tests & linters pass locally', done: false },
          { id: 'pr-2', text: 'No leftover debug / console logs', done: false },
          { id: 'pr-3', text: 'Edge cases & error paths handled', done: false },
          { id: 'pr-4', text: 'Migrations / breaking changes noted', done: false },
          { id: 'pr-5', text: 'Self-reviewed full diff', done: false }
        ]
      },
      {
        id: 'tpl-deploy',
        name: 'Prod Deploy',
        items: [
          { id: 'dp-1', text: 'Rollback plan & backup verified', done: false },
          { id: 'dp-2', text: 'Env vars & secrets up to date', done: false },
          { id: 'dp-3', text: 'DB migrations dry-run clean', done: false },
          { id: 'dp-4', text: 'Health check & error logs watched', done: false },
          { id: 'dp-5', text: 'Release tagged & announced', done: false }
        ]
      },
      {
        id: 'tpl-incident',
        name: 'Incident Triage',
        items: [
          { id: 'in-1', text: 'Confirm blast radius & user impact', done: false },
          { id: 'in-2', text: 'Check recent deploys & feature flags', done: false },
          { id: 'in-3', text: 'Inspect error spikes & latency metrics', done: false },
          { id: 'in-4', text: 'Mitigate or roll back first', done: false },
          { id: 'in-5', text: 'Capture timeline for postmortem', done: false }
        ]
      }
    ];
  }

  function getTemplates(widget) {
    return Array.isArray(widget.config?.templates) && widget.config.templates.length
      ? widget.config.templates
      : defaultChecklists();
  }

  HB.widgets.register({
    type: 'dev-checklists',
    title: 'Dev Checklists',
    description: 'Resettable templates (PR Review, Prod Deploy, Incident Triage) with 1-click reset.',
    icon: 'tab-todos',
    category: 'Developer',
    allowMultiple: true,
    defaultSize: { w: 4, h: 4 },
    minSize: { w: 3, h: 3 },
    maxSize: { w: 6, h: 6 },
    presets: [
      { label: '4×3', w: 4, h: 3 },
      { label: '4×4', w: 4, h: 4 },
      { label: '6×4', w: 6, h: 4 }
    ],

    getHeader() {
      return { title: 'Dev Checklists' };
    },

    render(bodyEl, widget) {
      clear(bodyEl);
      const templates = getTemplates(widget);
      const active = templates.find(t => t.id === widget.config?.activeId) || templates[0];
      const doneCount = active.items.filter(it => it.done).length;
      const totalCount = active.items.length;

      function saveTemplates(nextTemplates, nextActiveId = active.id) {
        updateWidgetConfig(widget.id, cfg => {
          cfg.templates = nextTemplates;
          cfg.activeId = nextActiveId;
        });
      }

      const tplSelect = h('select', { class: 'widget-note-select', 'aria-label': 'Checklist template' },
        ...templates.map(t => h('option', {
          value: t.id,
          text: t.name,
          selected: t.id === active.id
        }))
      );

      tplSelect.onchange = () => {
        saveTemplates(templates, tplSelect.value);
      };

      const progressBadge = h('span', {
        class: `wg-chk-prog${totalCount && doneCount === totalCount ? ' is-complete' : ''}`,
        text: `${doneCount}/${totalCount}`
      });

      const resetBtn = h('button', {
        type: 'button',
        class: 'btn btn-sm',
        text: 'Reset',
        title: 'Uncheck all items in this template',
        onclick: () => {
          const next = templates.map(t => (
            t.id === active.id
              ? { ...t, items: t.items.map(it => ({ ...it, done: false })) }
              : t
          ));
          saveTemplates(next);
          toast(`Reset "${active.name}"`);
        }
      });

      let showNewTpl = false;
      const newTplIn = h('input', {
        type: 'text',
        class: 'widget-inline-input',
        placeholder: 'New template name...'
      });

      function createTemplate() {
        const name = newTplIn.value.trim();
        if (!name) return;
        const created = { id: uid('tpl'), name, items: [] };
        saveTemplates([...templates, created], created.id);
      }
      newTplIn.addEventListener('keydown', e => { if (e.key === 'Enter') createTemplate(); });

      const newTplRow = h('div', { class: 'widget-inline-form wg-chk-newtpl', hidden: true },
        newTplIn,
        h('button', { type: 'button', class: 'btn btn-sm btn-primary', text: 'Create', onclick: createTemplate })
      );

      const newTplBtn = h('button', {
        type: 'button',
        class: 'btn btn-sm',
        text: '+ Tpl',
        title: 'Add new checklist template',
        onclick: () => {
          showNewTpl = !showNewTpl;
          newTplRow.hidden = !showNewTpl;
          if (showNewTpl) newTplIn.focus();
        }
      });

      const topBar = h('div', { class: 'wg-chk-bar' }, tplSelect, progressBadge, resetBtn, newTplBtn);

      const listEl = h('div', { class: 'wg-chk-list' });
      if (!active.items.length) {
        listEl.appendChild(h('div', { class: 'widget-empty-compact', text: 'No steps yet. Add one below.' }));
      } else {
        active.items.forEach(item => {
          const cb = h('input', {
            type: 'checkbox',
            checked: !!item.done,
            onchange: () => {
              const next = templates.map(t => (
                t.id === active.id
                  ? { ...t, items: t.items.map(x => (x.id === item.id ? { ...x, done: cb.checked } : x)) }
                  : t
              ));
              saveTemplates(next);
            }
          });

          listEl.appendChild(
            h('div', { class: `wg-chk-row${item.done ? ' is-done' : ''}` },
              h('label', { class: 'wg-chk-label' },
                cb,
                h('span', { class: 'wg-chk-text', text: item.text })
              ),
              h('button', {
                type: 'button',
                class: 'icon-btn',
                title: 'Remove step',
                text: '✕',
                onclick: () => {
                  const next = templates.map(t => (
                    t.id === active.id
                      ? { ...t, items: t.items.filter(x => x.id !== item.id) }
                      : t
                  ));
                  saveTemplates(next);
                }
              })
            )
          );
        });
      }

      const addItemIn = h('input', {
        type: 'text',
        class: 'widget-inline-input',
        placeholder: `Add step to ${active.name}...`
      });
      function addStep() {
        const text = addItemIn.value.trim();
        if (!text) return;
        const next = templates.map(t => (
          t.id === active.id
            ? { ...t, items: [...t.items, { id: uid('ci'), text, done: false }] }
            : t
        ));
        saveTemplates(next);
      }
      addItemIn.addEventListener('keydown', e => { if (e.key === 'Enter') addStep(); });

      const addForm = h('div', { class: 'widget-inline-form wg-chk-add' },
        addItemIn,
        h('button', { type: 'button', class: 'btn btn-sm btn-primary', text: '+', title: 'Add step', onclick: addStep })
      );

      bodyEl.append(topBar, newTplRow, listEl, addForm);
    },

    renderConfig(container, widget, onSave) {
      let templates = getTemplates(widget).map(t => ({ ...t, items: [...t.items] }));
      const list = h('div', { class: 'wg-chk-cfg-list' });

      function paint() {
        clear(list);
        templates.forEach((tpl, idx) => {
          const nameIn = h('input', {
            type: 'text',
            class: 'form-control',
            value: tpl.name,
            oninput: () => { tpl.name = nameIn.value; }
          });
          const delBtn = h('button', {
            type: 'button',
            class: 'btn btn-sm',
            text: 'Delete',
            disabled: templates.length <= 1,
            onclick: () => {
              if (templates.length <= 1) return;
              templates.splice(idx, 1);
              paint();
            }
          });
          list.appendChild(h('div', { class: 'wg-chk-cfg-row' }, nameIn, delBtn));
        });
      }

      const restoreBtn = h('button', {
        type: 'button',
        class: 'btn btn-sm',
        text: 'Restore default templates',
        onclick: () => {
          templates = defaultChecklists();
          paint();
        }
      });

      paint();
      container.append(
        h('div', { class: 'form-group' }, h('label', { text: 'Checklist Templates' }), list),
        restoreBtn
      );

      return () => {
        const cleaned = templates
          .map(t => ({ ...t, name: (t.name || '').trim() || 'Untitled' }))
          .filter(Boolean);
        onSave({
          templates: cleaned.length ? cleaned : defaultChecklists(),
          activeId: cleaned[0]?.id || 'tpl-pr'
        });
      };
    }
  });

  /* =====================================================================
   * 5. Multi-Tab Payload Scratchpad
   * ===================================================================== */
  function defaultPayloadTabs() {
    return [
      { id: 'pt-1', name: 'JSON', content: '{\n  "event": "test",\n  "ok": true\n}' },
      { id: 'pt-2', name: 'SQL', content: 'SELECT id, email, created_at\nFROM users\nORDER BY created_at DESC\nLIMIT 20;' },
      { id: 'pt-3', name: 'cURL', content: 'curl -sS -X POST http://localhost:8080/api/v1/items \\\n  -H "Content-Type: application/json" \\\n  -d \'{"name":"demo"}\'' }
    ];
  }

  function getPayloadTabs(widget) {
    return Array.isArray(widget.config?.tabs) && widget.config.tabs.length
      ? widget.config.tabs
      : defaultPayloadTabs();
  }

  HB.widgets.register({
    type: 'payload-pad',
    title: 'Payload Scratchpad',
    description: 'Multi-tab monospace scratchpad for JSON bodies, SQL queries, and cURL templates.',
    icon: 'tool-json',
    category: 'Developer',
    allowMultiple: true,
    defaultSize: { w: 5, h: 4 },
    minSize: { w: 3, h: 3 },
    maxSize: { w: 10, h: 7 },
    presets: [
      { label: '4×3', w: 4, h: 3 },
      { label: '5×4', w: 5, h: 4 },
      { label: '6×5', w: 6, h: 5 },
      { label: '8×5', w: 8, h: 5 }
    ],

    getHeader() {
      return { title: 'Payload Pad' };
    },

    render(bodyEl, widget) {
      clear(bodyEl);
      let tabs = getPayloadTabs(widget).map(t => ({ ...t }));
      let activeId = tabs.some(t => t.id === widget.config?.activeId)
        ? widget.config.activeId
        : tabs[0].id;
      let saveTimer = null;

      const tabStrip = h('div', { class: 'wg-pad-tabs', role: 'tablist' });
      const statsEl = h('span', { class: 'wg-muted-count' });
      const textarea = h('textarea', {
        class: 'widget-note-area wg-code-area wg-pad-area',
        placeholder: 'Paste JSON, SQL, cURL, or scratch payload...',
        spellcheck: 'false'
      });

      const activeTab = () => tabs.find(t => t.id === activeId) || tabs[0];

      function persist(silent = true) {
        updateWidgetConfig(widget.id, cfg => {
          cfg.tabs = tabs.map(t => ({ ...t }));
          cfg.activeId = activeId;
        }, { silent });
      }

      function updateStats() {
        const val = textarea.value;
        const lines = val ? val.split('\n').length : 0;
        statsEl.textContent = `${lines}L · ${val.length}ch`;
      }

      function renderTabs() {
        clear(tabStrip);
        tabs.forEach(tab => {
          const isActive = tab.id === activeId;
          const tabBtn = h('button', {
            type: 'button',
            role: 'tab',
            'aria-selected': String(isActive),
            class: `wg-pad-tab${isActive ? ' active' : ''}`,
            title: isActive ? 'Double-click to rename' : `Switch to ${tab.name}`,
            onclick: () => {
              if (tab.id === activeId) return;
              activeId = tab.id;
              textarea.value = activeTab().content || '';
              updateStats();
              renderTabs();
              persist(true);
            },
            ondblclick: () => {
              const input = h('input', {
                type: 'text',
                class: 'wg-pad-rename',
                value: tab.name,
                maxlength: 20
              });
              let done = false;
              const commit = () => {
                if (done) return;
                done = true;
                const nextName = input.value.trim();
                if (nextName) tab.name = nextName;
                persist(true);
                renderTabs();
              };
              input.addEventListener('blur', commit);
              input.addEventListener('keydown', e => {
                if (e.key === 'Enter') commit();
                if (e.key === 'Escape') { done = true; renderTabs(); }
              });
              tabBtn.replaceWith(input);
              input.focus();
              input.select();
            }
          }, h('span', { text: tab.name }));

          if (tabs.length > 1) {
            const closeX = h('span', {
              class: 'wg-pad-tab-x',
              title: `Close ${tab.name}`,
              text: '×',
              onclick: e => {
                e.stopPropagation();
                tabs = tabs.filter(t => t.id !== tab.id);
                if (activeId === tab.id) activeId = tabs[0].id;
                textarea.value = activeTab().content || '';
                updateStats();
                renderTabs();
                persist(true);
              }
            });
            tabBtn.appendChild(closeX);
          }

          tabStrip.appendChild(tabBtn);
        });

        tabStrip.appendChild(
          h('button', {
            type: 'button',
            class: 'wg-pad-add',
            title: 'New scratchpad tab',
            text: '+',
            onclick: () => {
              const created = { id: uid('pt'), name: `Tab ${tabs.length + 1}`, content: '' };
              tabs.push(created);
              activeId = created.id;
              textarea.value = '';
              updateStats();
              renderTabs();
              persist(true);
              textarea.focus();
            }
          })
        );
      }

      textarea.addEventListener('input', () => {
        activeTab().content = textarea.value;
        updateStats();
        if (saveTimer) clearTimeout(saveTimer);
        saveTimer = setTimeout(() => {
          saveTimer = null;
          persist(true);
        }, 300);
      });

      textarea.addEventListener('keydown', e => {
        if (e.key === 'Tab') {
          e.preventDefault();
          const start = textarea.selectionStart;
          const end = textarea.selectionEnd;
          textarea.value = textarea.value.slice(0, start) + '  ' + textarea.value.slice(end);
          textarea.selectionStart = textarea.selectionEnd = start + 2;
          activeTab().content = textarea.value;
          updateStats();
        }
      });

      textarea.addEventListener('blur', () => {
        if (saveTimer) {
          clearTimeout(saveTimer);
          saveTimer = null;
          persist(true);
        }
      });

      const actions = h('div', { class: 'wg-pad-actions' },
        statsEl,
        h('div', { class: 'wg-url-actions' },
          h('button', {
            type: 'button',
            class: 'btn btn-sm',
            text: 'Format',
            title: 'Pretty-print JSON or trim trailing whitespace',
            onclick: () => {
              const raw = textarea.value;
              if (!raw.trim()) return;
              try {
                textarea.value = JSON.stringify(JSON.parse(raw), null, 2);
                toast('Formatted JSON');
              } catch {
                textarea.value = raw.split('\n').map(l => l.replace(/\s+$/, '')).join('\n').trim();
                toast('Trimmed whitespace');
              }
              activeTab().content = textarea.value;
              updateStats();
              persist(true);
            }
          }),
          h('button', {
            type: 'button',
            class: 'btn btn-sm',
            text: 'Clear',
            onclick: () => {
              textarea.value = '';
              activeTab().content = '';
              updateStats();
              persist(true);
            }
          }),
          h('button', {
            type: 'button',
            class: 'btn btn-sm btn-primary',
            text: 'Copy',
            onclick: () => {
              if (!textarea.value) { toast('Tab is empty'); return; }
              copyText(textarea.value, `Copied "${activeTab().name}"`);
            }
          })
        )
      );

      textarea.value = activeTab().content || '';
      updateStats();
      renderTabs();
      bodyEl.append(tabStrip, textarea, actions);

      return () => {
        if (saveTimer) {
          clearTimeout(saveTimer);
          persist(true);
        }
      };
    }
  });
})();
