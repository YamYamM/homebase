/*
 * widgets/category.js — resizable Category / Shortcut Group widget.
 * Renders a category's shortcuts inside an internal grid honoring Detailed / Compact Icons.
 */
(function () {
  const HB = (window.HB = window.HB || {});
  const { h, clear } = HB.dom;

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
          onClick: () => HB.shortcutModal?.open(null, cat.id)
        }
      };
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

      const grid = h('div', { class: 'cards-grid widget-cards-grid', dataset: { categoryId: cat.id } },
        items.map(sc => ctx.buildCard(sc, { inWidget: true }))
      );
      bodyEl.appendChild(grid);
    },

    renderConfig(container, widget, onSave) {
      const cats = HB.store.state.categories || [];
      const sel = h('select', { class: 'form-control' },
        cats.map(c => h('option', {
          value: c.id,
          text: `${c.emoji ? c.emoji + ' ' : ''}${c.name}`,
          selected: c.id === widget.config?.categoryId
        }))
      );
      container.appendChild(
        h('div', { class: 'form-group' },
          h('label', { text: 'Category' }),
          sel
        )
      );
      return () => onSave({ categoryId: sel.value });
    }
  });
})();
