/*
 * widgets/category.js — resizable Category / Shortcut Group widget.
 * Renders a category's shortcuts inside an internal grid honoring Detailed / Compact Icons.
 */
(function () {
  const HB = (window.HB = window.HB || {});
  const { h, clear } = HB.dom;

  function buildCompactLinkList(items) {
    const openNew = !!HB.store.state.settings?.openNewTab;
    const list = h('div', { class: 'wg-link-list' });
    items.forEach(sc => {
      const href = HB.url.normalizeUrl(sc.url) || '#';
      const target = sc.target === 'default' ? (openNew ? '_blank' : '_self') : sc.target;
      const icon = sc.emoji
        ? h('span', { class: 'wg-link-ico', text: sc.emoji })
        : sc.iconData
          ? h('img', { class: 'wg-link-img', src: sc.iconData, alt: '' })
          : h('span', { class: 'wg-link-dot', style: { background: sc.color || 'var(--accent)' } });
      list.appendChild(
        h('a', {
          class: 'wg-link-row',
          href,
          target,
          rel: target === '_blank' ? 'noopener noreferrer' : null,
          title: sc.url
        },
          icon,
          h('span', { class: 'wg-link-title', text: sc.title }),
          h('span', { class: 'wg-link-host', text: sc.url.replace(/^https?:\/\/(www\.)?/i, '').split('/')[0] })
        )
      );
    });
    return list;
  }

  HB.widgets.buildCompactLinkList = buildCompactLinkList;

  HB.widgets.register({
    type: 'category',
    title: 'Shortcut Group',
    description: 'Resizable container holding all shortcuts in a category.',
    icon: 'layers',
    allowMultiple: true,
    defaultSize: { w: 6, h: 3 },
    minSize: { w: 3, h: 2 },
    maxSize: { w: 12, h: 8 },
    presets: [
      { label: '4×3', w: 4, h: 3 },
      { label: '6×3', w: 6, h: 3 },
      { label: '12×3', w: 12, h: 3 },
      { label: '6×5', w: 6, h: 5 }
    ],

    getHeader(widget) {
      const cat = (HB.store.state.categories || []).find(c => c.id === widget.config?.categoryId);
      if (!cat) return { title: 'Shortcut Group', dotColor: '' };
      const count = (HB.store.state.shortcuts || []).filter(sc => sc.categoryId === cat.id).length;
      return {
        title: `${cat.emoji ? cat.emoji + ' ' : ''}${cat.name}`,
        meta: `(${count})`,
        dotColor: cat.color || '',
        headerAction: {
          label: '+ Add',
          title: `Add shortcut to ${cat.name}`,
          placement: 'inline',
          onClick: () => HB.shortcutModal?.open(null, cat.id)
        }
      };
    },

    getHeaderControls(widget) {
      const isList = widget.config?.layout === 'list';
      const title = isList
        ? 'Layout: Compact List (click to switch to Card Grid)'
        : 'Layout: Card Grid (click to switch to Compact List)';
      return [
        {
          icon: isList ? 'list' : 'group-productivity',
          title,
          ariaLabel: title,
          pressed: isList,
          onClick: () => {
            HB.store.update(s => {
              const target = (s.widgets || []).find(w => w.id === widget.id);
              if (!target) return;
              target.config = { ...(target.config || {}), layout: isList ? 'cards' : 'list' };
            }, ['widgets']);
          }
        }
      ];
    },

    render(bodyEl, widget, ctx) {
      clear(bodyEl);
      const catId = widget.config?.categoryId;
      const cat = (HB.store.state.categories || []).find(c => c.id === catId);
      if (!cat) {
        bodyEl.appendChild(h('div', { class: 'widget-empty', text: 'Category not found. Choose one in widget settings.' }));
        return;
      }

      const items = (ctx.visibleShortcuts || []).filter(sc => sc.categoryId === cat.id);
      if (!items.length) {
        bodyEl.appendChild(
          h('div', { class: 'widget-empty' },
            h('span', { text: 'No shortcuts in this group yet.' }),
            h('button', {
              type: 'button',
              class: 'btn btn-sm',
              text: '+ Add shortcut',
              onclick: () => HB.shortcutModal?.open(null, cat.id)
            })
          )
        );
        return;
      }

      const layout = widget.config?.layout === 'list' ? 'list' : 'cards';
      if (layout === 'list') {
        bodyEl.appendChild(buildCompactLinkList(items));
        return;
      }

      const grid = h('div', { class: 'cards-grid widget-cards-grid', dataset: { categoryId: cat.id } },
        items.map(sc => ctx.buildCard(sc, { inWidget: true }))
      );
      bodyEl.appendChild(grid);
    },

    renderConfig(container, widget, onSave) {
      const cats = HB.store.state.categories || [];
      const currentLayout = widget.config?.layout === 'list' ? 'list' : 'cards';
      const sel = h('select', { class: 'form-control' },
        cats.map(c => h('option', {
          value: c.id,
          text: `${c.emoji ? c.emoji + ' ' : ''}${c.name}`,
          selected: c.id === widget.config?.categoryId
        }))
      );
      const layoutSel = h('select', { class: 'form-control' },
        h('option', { value: 'cards', text: 'Card Grid (default)', selected: currentLayout === 'cards' }),
        h('option', { value: 'list', text: 'Compact Link List', selected: currentLayout === 'list' })
      );
      container.append(
        h('div', { class: 'form-group' },
          h('label', { text: 'Category' }),
          sel
        ),
        h('div', { class: 'form-group' },
          h('label', { text: 'Display Layout' }),
          layoutSel
        )
      );
      return () => onSave({ categoryId: sel.value, layout: layoutSel.value });
    }
  });
})();
