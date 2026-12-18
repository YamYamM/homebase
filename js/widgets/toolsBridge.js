/*
 * widgets/toolsBridge.js — registers every Developer Tool and Utility from HB.tools
 * as a resizable, lazy-loaded widget on the 12-column board canvas.
 */
(function () {
  const HB = (window.HB = window.HB || {});
  const { h, clear } = HB.dom;

  const WIDE_TOOLS = new Set(['json', 'diff', 'jwt', 'regex']);

  function registerToolWidgets() {
    if (!HB.tools || !HB.widgets) return;
    const panelTools = HB.tools.list().filter(t => t.surface !== 'tab');

    panelTools.forEach(stub => {
      const isWide = WIDE_TOOLS.has(stub.id);
      const groupCategory = stub.group === 'developer' ? 'Developer' : 'Utilities';

      HB.widgets.register({
        type: `tool-${stub.id}`,
        title: stub.title,
        description: `${groupCategory} tool — runs inline on your board.`,
        icon: `tool-${stub.id}`,
        category: groupCategory,
        allowMultiple: false,
        defaultSize: isWide ? { w: 6, h: 5 } : { w: 5, h: 4 },
        minSize: isWide ? { w: 4, h: 4 } : { w: 4, h: 3 },
        maxSize: isWide ? { w: 12, h: 8 } : { w: 10, h: 7 },
        presets: isWide
          ? [
              { label: '6×4', w: 6, h: 4 },
              { label: '6×5', w: 6, h: 5 },
              { label: '8×6', w: 8, h: 6 },
              { label: '12×6', w: 12, h: 6 }
            ]
          : [
              { label: '4×3', w: 4, h: 3 },
              { label: '5×4', w: 5, h: 4 },
              { label: '6×5', w: 6, h: 5 }
            ],

        getHeader() {
          return {
            title: stub.label || stub.title,
            headerAction: {
              label: 'Expand',
              title: `Open ${stub.title} in full modal`,
              onClick: () => HB.sidebar?.openTool?.(stub.id)
            }
          };
        },

        render(bodyEl) {
          clear(bodyEl);
          let alive = true;
          let toolCleanup = null;

          const wrap = h('div', { class: 'wg-tool-host' },
            h('div', { class: 'widget-empty-compact', text: `Loading ${stub.title}...` })
          );
          bodyEl.appendChild(wrap);

          const mount = tool => {
            if (!alive || !tool || typeof tool.render !== 'function' || !wrap.isConnected) return;
            clear(wrap);
            try {
              const res = tool.render(wrap, {
                root: wrap,
                store: HB.store,
                events: HB.events,
                dom: HB.dom,
                setBadge: () => {}
              });
              if (typeof res === 'function') toolCleanup = res;
            } catch (err) {
              console.error(`[widgets] tool "${stub.id}" failed to render`, err);
              wrap.appendChild(h('div', { class: 'status-text', text: `Failed to render: ${err.message}` }));
            }
          };

          if (!stub.lazy && typeof stub.render === 'function') {
            queueMicrotask(() => mount(stub));
          } else {
            HB.tools.load(stub.id)
              .then(mount)
              .catch(err => {
                console.error(`[widgets] tool "${stub.id}" failed to load`, err);
                if (alive && wrap.isConnected) {
                  clear(wrap);
                  wrap.appendChild(h('div', { class: 'status-text', text: `Failed to load ${stub.title}` }));
                }
              });
          }

          return () => {
            alive = false;
            if (typeof toolCleanup === 'function') {
              try { toolCleanup(); } catch {}
              toolCleanup = null;
            }
          };
        }
      });
    });
  }

  registerToolWidgets();
})();
