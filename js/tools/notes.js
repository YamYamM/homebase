/* Notes / Scratchpad */
(function () {
  const HB = window.HB;
  const { h } = HB.dom;

  HB.tools.register({
    id: 'notes',
    title: 'Notes / Scratchpad',
    icon: '📝',
    group: 'productivity',

    render(root, ctx) {
      const area = h('textarea', {
        class: 'ws-textarea',
        placeholder: 'Offline scratchpad — saved automatically in localStorage...',
        value: ctx.store.state.settings.notes || '',
        oninput: () => ctx.store.update(s => { s.settings.notes = area.value; })
      });

      root.append(
        area,
        h('div', { class: 'dev-controls' },
          h('button', {
            class: 'btn btn-sm',
            text: 'Copy Notes',
            onclick: () => ctx.dom.copyText(ctx.store.state.settings.notes || '', 'Notes copied')
          }),
          h('button', {
            class: 'btn btn-sm btn-danger',
            text: 'Clear',
            onclick: () => { area.value = ''; ctx.store.update(s => { s.settings.notes = ''; }); }
          })
        )
      );

      // Refresh when notes are replaced from outside (backup import).
      ctx.store.on('notes', () => { area.value = ctx.store.state.settings.notes || ''; });
    }
  });
})();
