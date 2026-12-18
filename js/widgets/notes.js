/*
 * widgets/notes.js — inline Quick Notes scratchpad widget synced with HB.store.state.settings.notes.
 */
(function () {
  const HB = (window.HB = window.HB || {});
  const { h, clear, uid } = HB.dom;

  function resolveNote(noteId) {
    const notes = HB.store.state.settings.notes || [];
    if (noteId) {
      const exact = notes.find(n => n.id === noteId);
      if (exact) return exact;
    }
    const pinned = notes.find(n => n.pinned);
    if (pinned) return pinned;
    return notes[0] || null;
  }

  HB.widgets.register({
    type: 'notes',
    title: 'Quick Notes',
    description: 'Inline scratchpad synced live with your Notes tab.',
    icon: 'tab-notes',
    allowMultiple: true,
    defaultSize: { w: 4, h: 4 },
    minSize: { w: 3, h: 3 },
    maxSize: { w: 8, h: 7 },
    presets: [
      { label: '4×4', w: 4, h: 4 },
      { label: '6×4', w: 6, h: 4 },
      { label: '6×6', w: 6, h: 6 }
    ],

    getHeader(widget) {
      const note = resolveNote(widget.config?.noteId);
      return {
        title: note ? (note.title || 'Untitled note') : 'Quick Notes',
        headerAction: {
          label: 'Open',
          title: 'Open full Notes tab',
          onClick: () => {
            if (note) HB.store.update(s => { s.settings.activeNoteId = note.id; }, ['notes']);
            HB.store.setActiveTab('notes');
          }
        }
      };
    },

    render(bodyEl, widget) {
      clear(bodyEl);
      let saveTimer = null;
      let isTyping = false;

      const select = h('select', { class: 'widget-note-select', 'aria-label': 'Select note' });
      const newBtn = h('button', {
        type: 'button',
        class: 'btn btn-sm',
        text: '+ New',
        title: 'Create a new note',
        onclick: () => {
          const created = HB.store.normalizeNote({
            id: uid('note'),
            title: 'Quick Note',
            content: '',
            createdAt: Date.now(),
            updatedAt: Date.now()
          });
          HB.store.update(s => {
            s.settings.notes.unshift(created);
            const targetWg = (s.widgets || []).find(w => w.id === widget.id);
            if (targetWg) targetWg.config = { ...(targetWg.config || {}), noteId: created.id };
          }, ['notes', 'widgets']);
        }
      });

      const toolbar = h('div', { class: 'widget-note-bar' }, select, newBtn);
      const textarea = h('textarea', {
        class: 'widget-note-area',
        placeholder: 'Jot something down...'
      });

      let currentNoteId = widget.config?.noteId || '';

      function syncFromStore() {
        const notes = HB.store.state.settings.notes || [];
        const active = resolveNote(currentNoteId);
        currentNoteId = active ? active.id : '';

        select.replaceChildren(
          ...(notes.length
            ? notes.map(n => h('option', {
                value: n.id,
                text: `${n.pinned ? '★ ' : ''}${n.title || 'Untitled note'}`,
                selected: active && n.id === active.id
              }))
            : [h('option', { value: '', text: 'New scratchpad...' })])
        );

        if (!isTyping) {
          textarea.value = active ? (active.content || '') : '';
        }
      }

      select.onchange = () => {
        currentNoteId = select.value;
        HB.store.update(s => {
          const targetWg = (s.widgets || []).find(w => w.id === widget.id);
          if (targetWg) targetWg.config = { ...(targetWg.config || {}), noteId: currentNoteId };
        }, ['widgets']);
        isTyping = false;
        syncFromStore();
      };

      function commitText() {
        const content = textarea.value;
        HB.store.update(s => {
          let target = s.settings.notes.find(n => n.id === currentNoteId);
          if (!target) {
            target = HB.store.normalizeNote({
              id: uid('note'),
              title: 'Quick Note',
              content,
              createdAt: Date.now(),
              updatedAt: Date.now()
            });
            s.settings.notes.unshift(target);
            currentNoteId = target.id;
            const targetWg = (s.widgets || []).find(w => w.id === widget.id);
            if (targetWg) targetWg.config = { ...(targetWg.config || {}), noteId: target.id };
          } else {
            target.content = content;
            target.updatedAt = Date.now();
          }
        }, ['notes']);
      }

      textarea.addEventListener('input', () => {
        isTyping = true;
        if (saveTimer) clearTimeout(saveTimer);
        saveTimer = setTimeout(() => {
          commitText();
          isTyping = false;
        }, 350);
      });

      textarea.addEventListener('blur', () => {
        if (saveTimer) {
          clearTimeout(saveTimer);
          saveTimer = null;
          commitText();
        }
        isTyping = false;
      });

      bodyEl.append(toolbar, textarea);
      syncFromStore();

      const unsub = HB.store.on('notes', syncFromStore);
      return () => {
        if (saveTimer) {
          clearTimeout(saveTimer);
          commitText();
        }
        if (unsub) unsub();
      };
    }
  });
})();
