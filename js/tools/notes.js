/* Notes workspace tool — multi-note split view, GFM Markdown Write/Split/Preview, [[wiki-links]] & backlinks, inline #tags, Daily Notes & templates. */
(function () {
  const HB = window.HB;
  const { h, clear, uid, toast, copyText, download } = HB.dom;
  const M = HB.notesModel;
  const MD = HB.notesMarkdown;

  HB.tools.register({
    id: 'notes',
    title: 'Notes',
    icon: '📝',
    group: 'productivity',

    render(root, ctx) {
      const { store } = ctx;
      const settingsOf = () => store.state.settings;
      const notesOf = () => settingsOf().notes || [];
      const profilesOf = () => store.state.profiles || [];

      const ui = {
        boardFilter: 'all',
        tagFilter: '',
        search: '',
        templateMenuOpen: false,
        colorMenuOpen: false
      };

      let saveTimer = null;
      let suppressStoreSync = false;

      function commitNotes(mutator, notifyTopics = ['notes']) {
        suppressStoreSync = true;
        try {
          store.update(mutator, notifyTopics);
        } finally {
          suppressStoreSync = false;
        }
      }

      function scheduleSave() {
        clearTimeout(saveTimer);
        saveTimer = setTimeout(() => {
          store.save();
        }, 180);
      }

      function activeNote() {
        const list = notesOf();
        const id = settingsOf().activeNoteId;
        return list.find(n => n.id === id) || list[0] || null;
      }

      function selectNote(noteId, { focusEditor = false } = {}) {
        if (settingsOf().activeNoteId !== noteId) {
          commitNotes(s => { s.settings.activeNoteId = noteId; });
        }
        renderWorkspace();
        if (focusEditor && settingsOf().notesMode !== 'preview') {
          setTimeout(() => editorArea.focus(), 0);
        }
      }

      function createNote(fields = {}, { focus = 'title' } = {}) {
        const defaultBoard = ui.boardFilter !== 'all' && ui.boardFilter !== 'unassigned'
          ? (ui.boardFilter === 'current' ? settingsOf().activeProfileId : ui.boardFilter)
          : '';
        const note = store.normalizeNote({
          id: uid('note'),
          title: '',
          content: '',
          boardId: defaultBoard,
          ...fields,
          createdAt: Date.now(),
          updatedAt: Date.now()
        });
        commitNotes(s => {
          s.settings.notes.unshift(note);
          s.settings.activeNoteId = note.id;
          if (s.settings.notesView === 'pinned' && !note.pinned) s.settings.notesView = 'all';
          if (s.settings.notesView === 'daily' && !M.isDailyNote(note)) s.settings.notesView = 'all';
        });
        renderWorkspace();
        setTimeout(() => {
          if (focus === 'editor' && settingsOf().notesMode !== 'preview') editorArea.focus();
          else if (focus === 'title') { titleInput.focus(); titleInput.select(); }
        }, 0);
        return note;
      }

      function openOrCreateDailyNote() {
        const today = M.todayISO();
        const existing = notesOf().find(n => n.dailyDate === today);
        if (existing) {
          selectNote(existing.id, { focusEditor: true });
          return existing;
        }
        const defaultBoard = ui.boardFilter !== 'all' && ui.boardFilter !== 'unassigned'
          ? (ui.boardFilter === 'current' ? settingsOf().activeProfileId : ui.boardFilter)
          : '';
        const note = createNote(M.buildDailyNote(today, defaultBoard), { focus: 'editor' });
        toast(`Opened Daily Note · ${today}`);
        return note;
      }

      function deleteNote(noteId) {
        const list = notesOf();
        const idx = list.findIndex(n => n.id === noteId);
        if (idx === -1) return;
        const snapshot = {
          ...list[idx],
          tags: [...(list[idx].tags || [])]
        };
        const title = M.displayTitle(snapshot);
        commitNotes(s => {
          s.settings.notes = s.settings.notes.filter(n => n.id !== noteId);
          if (s.settings.activeNoteId === noteId) {
            const next = s.settings.notes[Math.min(idx, s.settings.notes.length - 1)];
            s.settings.activeNoteId = next ? next.id : '';
          }
        });
        renderWorkspace();

        toast(`Deleted "${title}"`, {
          label: 'Undo',
          onClick: () => {
            commitNotes(s => {
              if (s.settings.notes.some(n => n.id === snapshot.id)) return;
              const insertAt = Math.min(idx, s.settings.notes.length);
              s.settings.notes.splice(insertAt, 0, snapshot);
              s.settings.activeNoteId = snapshot.id;
            });
            renderWorkspace();
          }
        });
      }

      /* ---------------- Sidebar Elements ---------------- */

      const templateMenu = h('div', { class: 'notes-popover-menu', hidden: true });
      M.TEMPLATES.forEach(tpl => {
        templateMenu.appendChild(h('button', {
          type: 'button',
          className: 'notes-popover-item',
          text: tpl.label,
          onclick: () => {
            ui.templateMenuOpen = false;
            templateMenu.hidden = true;
            createNote(tpl.build(M.todayISO()), { focus: 'editor' });
          }
        }));
      });

      const btnTemplates = h('button', {
        type: 'button',
        className: 'btn btn-sm notes-tpl-btn',
        title: 'New from template',
        'aria-label': 'New note from template',
        text: '▾',
        onclick: e => {
          e.stopPropagation();
          ui.templateMenuOpen = !ui.templateMenuOpen;
          templateMenu.hidden = !ui.templateMenuOpen;
          ui.colorMenuOpen = false;
          colorPopover.hidden = true;
        }
      });

      const searchInput = h('input', {
        type: 'text',
        className: 'notes-search-input',
        placeholder: 'Search notes, #tags…',
        'aria-label': 'Search notes',
        oninput: () => {
          ui.search = searchInput.value.trim();
          btnClearSearch.hidden = !searchInput.value;
          renderSidebarList();
        }
      });

      const btnClearSearch = h('button', {
        type: 'button',
        className: 'notes-search-clear',
        title: 'Clear search',
        'aria-label': 'Clear search',
        text: '✕',
        hidden: true,
        onclick: () => {
          searchInput.value = '';
          ui.search = '';
          btnClearSearch.hidden = true;
          renderSidebarList();
          searchInput.focus();
        }
      });

      const viewTabsEl = h('div', { class: 'notes-view-tabs', role: 'tablist', 'aria-label': 'Note views' });
      const filterBoardSel = h('select', {
        className: 'notes-filter-select',
        'aria-label': 'Filter notes by board',
        onchange: () => { ui.boardFilter = filterBoardSel.value; renderSidebarList(); }
      });
      const sortSel = h('select', {
        className: 'notes-filter-select',
        'aria-label': 'Sort notes',
        onchange: () => {
          commitNotes(s => { s.settings.notesSort = sortSel.value; });
          renderSidebarList();
        }
      },
        h('option', { value: 'updated', text: 'Sort: Updated' }),
        h('option', { value: 'created', text: 'Sort: Created' }),
        h('option', { value: 'title', text: 'Sort: Title' })
      );

      const tagStripEl = h('div', { class: 'notes-tag-strip', hidden: true });
      const noteListEl = h('div', { class: 'notes-card-list', role: 'listbox', 'aria-label': 'Notes list' });

      const sidebarEl = h('aside', { class: 'notes-sidebar', 'aria-label': 'Notes navigation' },
        h('div', { class: 'notes-sidebar-actions' },
          h('div', { class: 'notes-new-group' },
            h('button', {
              type: 'button',
              className: 'btn btn-primary btn-sm notes-new-btn',
              text: '+ New',
              onclick: () => createNote({}, { focus: 'title' })
            }),
            btnTemplates,
            templateMenu
          ),
          h('button', {
            type: 'button',
            className: 'btn btn-sm',
            title: "Open or create Today's Daily Note",
            text: '📅 Today',
            onclick: openOrCreateDailyNote
          })
        ),
        h('div', { class: 'notes-search-wrap' }, searchInput, btnClearSearch),
        viewTabsEl,
        h('div', { class: 'notes-filter-row' }, filterBoardSel, sortSel),
        tagStripEl,
        noteListEl
      );

      /* ---------------- Main Studio Elements ---------------- */

      const btnToggleSidebar = h('button', {
        type: 'button',
        className: 'icon-btn notes-sidebar-toggle',
        title: 'Toggle notes sidebar (Focus mode)',
        'aria-label': 'Toggle notes sidebar',
        text: '☰',
        onclick: () => {
          commitNotes(s => { s.settings.notesSidebarOpen = !s.settings.notesSidebarOpen; });
          syncSidebarState();
        }
      });

      const titleInput = h('input', {
        type: 'text',
        className: 'notes-title-input',
        placeholder: 'Note title…',
        'aria-label': 'Note title',
        oninput: () => {
          const note = activeNote();
          if (!note) return;
          note.title = titleInput.value;
          note.updatedAt = Date.now();
          scheduleSave();
          renderSidebarList();
          renderBacklinks(note);
        }
      });

      const modeGroup = h('div', { class: 'notes-mode-switch', role: 'group', 'aria-label': 'Editor mode' });
      const btnPin = h('button', {
        type: 'button',
        className: 'icon-btn notes-top-btn',
        title: 'Pin note',
        'aria-label': 'Pin note',
        text: '★',
        onclick: () => {
          const note = activeNote();
          if (!note) return;
          commitNotes(s => {
            const target = s.settings.notes.find(n => n.id === note.id);
            if (target) {
              target.pinned = !target.pinned;
              target.updatedAt = Date.now();
            }
          });
          renderWorkspace();
        }
      });

      const colorPopover = h('div', { class: 'notes-color-popover', hidden: true });
      const btnColor = h('button', {
        type: 'button',
        className: 'notes-color-dot-btn',
        title: 'Note color accent',
        'aria-label': 'Note color accent',
        onclick: e => {
          e.stopPropagation();
          ui.colorMenuOpen = !ui.colorMenuOpen;
          colorPopover.hidden = !ui.colorMenuOpen;
          ui.templateMenuOpen = false;
          templateMenu.hidden = true;
        }
      });

      const boardSelect = h('select', {
        className: 'notes-board-select',
        title: 'Link note to a Board',
        'aria-label': 'Link note to a Board',
        onchange: () => {
          const note = activeNote();
          if (!note) return;
          commitNotes(s => {
            const target = s.settings.notes.find(n => n.id === note.id);
            if (target) {
              target.boardId = boardSelect.value;
              target.updatedAt = Date.now();
            }
          });
          renderSidebarList();
        }
      });

      const btnCopyMd = h('button', {
        type: 'button',
        className: 'icon-btn notes-top-btn',
        title: 'Copy Markdown',
        'aria-label': 'Copy Markdown',
        text: '📋',
        onclick: () => {
          const note = activeNote();
          if (!note) return;
          copyText(note.content || '', 'Markdown copied');
        }
      });

      const btnDownloadMd = h('button', {
        type: 'button',
        className: 'icon-btn notes-top-btn',
        title: 'Export as .md file',
        'aria-label': 'Export as Markdown file',
        text: '⬇',
        onclick: () => {
          const note = activeNote();
          if (!note) return;
          const slug = M.displayTitle(note).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'note';
          download(`${slug}.md`, note.content || '', 'text/markdown;charset=utf-8');
          toast(`Exported ${slug}.md`);
        }
      });

      const btnDelete = h('button', {
        type: 'button',
        className: 'icon-btn notes-top-btn danger',
        title: 'Delete note',
        'aria-label': 'Delete note',
        text: '🗑',
        onclick: () => {
          const note = activeNote();
          if (note) deleteNote(note.id);
        }
      });

      const topBar = h('div', { class: 'notes-topbar' },
        h('div', { class: 'notes-topbar-left' }, btnToggleSidebar, titleInput),
        h('div', { class: 'notes-topbar-actions' },
          modeGroup,
          btnPin,
          h('div', { class: 'notes-color-wrap' }, btnColor, colorPopover),
          boardSelect,
          btnCopyMd,
          btnDownloadMd,
          btnDelete
        )
      );

      /* ---------------- Formatting Toolbar ---------------- */

      function mutateEditorContent(nextContent) {
        const note = activeNote();
        if (!note) return;
        note.content = nextContent;
        note.updatedAt = Date.now();
        scheduleSave();
        renderPreview(note);
        renderStats(note);
        renderTagsFooter(note);
        renderBacklinks(note);
        renderSidebarList();
      }

      const fmtButtons = [
        { label: 'B', title: 'Bold (Cmd/Ctrl+B)', cls: 'is-bold', run: () => MD.wrapSelection(editorArea, '**', '**', 'bold', mutateEditorContent) },
        { label: 'I', title: 'Italic (Cmd/Ctrl+I)', cls: 'is-italic', run: () => MD.wrapSelection(editorArea, '*', '*', 'italic', mutateEditorContent) },
        { label: 'S', title: 'Strikethrough (Cmd/Ctrl+Shift+X)', cls: 'is-strike', run: () => MD.wrapSelection(editorArea, '~~', '~~', 'text', mutateEditorContent) },
        { label: 'H2', title: 'Heading', run: () => MD.toggleLinePrefix(editorArea, '## ', mutateEditorContent) },
        { label: '☑', title: 'Checklist item', run: () => MD.toggleLinePrefix(editorArea, '- [ ] ', mutateEditorContent) },
        { label: '•', title: 'Bullet list', run: () => MD.toggleLinePrefix(editorArea, '- ', mutateEditorContent) },
        { label: '“', title: 'Blockquote', run: () => MD.toggleLinePrefix(editorArea, '> ', mutateEditorContent) },
        { label: '<>', title: 'Inline code (Cmd/Ctrl+E)', run: () => MD.wrapSelection(editorArea, '`', '`', 'code', mutateEditorContent) },
        { label: '```', title: 'Code block', run: () => MD.wrapSelection(editorArea, '\n```\n', '\n```\n', 'code', mutateEditorContent) },
        { label: '🔗', title: 'Markdown link', run: () => MD.wrapSelection(editorArea, '[', '](https://)', 'link text', mutateEditorContent) },
        { label: '[[]]', title: 'Wiki link to another note', run: () => MD.wrapSelection(editorArea, '[[', ']]', 'Note Title', mutateEditorContent) }
      ];

      const formatBar = h('div', { class: 'notes-format-bar' },
        fmtButtons.map(btn => h('button', {
          type: 'button',
          className: `notes-fmt-btn${btn.cls ? ' ' + btn.cls : ''}`,
          title: btn.title,
          text: btn.label,
          onclick: btn.run
        }))
      );

      /* ---------------- Editor & Preview Panes ---------------- */

      const editorArea = h('textarea', {
        className: 'notes-editor-textarea',
        placeholder: 'Write in Markdown… use #tags, - [ ] checklists, ```code```, or [[Wiki Links]]',
        'aria-label': 'Note Markdown editor',
        oninput: () => {
          mutateEditorContent(editorArea.value);
        },
        onkeydown: e => {
          MD.handleEditorKeydown(e, editorArea, mutateEditorContent);
        }
      });

      const previewPane = h('div', { class: 'notes-preview-pane notes-md' });
      const bodySplitEl = h('div', { class: 'notes-body' },
        h('div', { class: 'notes-editor-pane' }, editorArea),
        previewPane
      );

      const backlinksEl = h('div', { class: 'notes-backlinks', hidden: true });
      const tagsFooterEl = h('div', { class: 'notes-footer-tags' });
      const statsEl = h('div', { class: 'notes-stats' });

      const footerEl = h('div', { class: 'notes-footer' },
        backlinksEl,
        h('div', { class: 'notes-footer-meta' }, tagsFooterEl, statsEl)
      );

      const emptyEditorEl = h('div', { class: 'notes-empty-main', hidden: true },
        h('div', { class: 'notes-empty-icon', text: '📝' }),
        h('h3', { text: 'Your Markdown Notes Workspace' }),
        h('p', { text: 'Capture quick thoughts, code snippets, daily logs, and [[linked]] ideas—all stored offline.' }),
        h('div', { class: 'notes-empty-actions' },
          h('button', { type: 'button', className: 'btn btn-primary btn-sm', text: '+ New Note', onclick: () => createNote({}, { focus: 'title' }) }),
          h('button', { type: 'button', className: 'btn btn-sm', text: '📅 Today\'s Note', onclick: openOrCreateDailyNote }),
          ...M.TEMPLATES.slice(1, 3).map(tpl => h('button', {
            type: 'button',
            className: 'btn btn-sm',
            text: tpl.label,
            onclick: () => createNote(tpl.build(M.todayISO()), { focus: 'editor' })
          }))
        )
      );

      const editorWrap = h('div', { class: 'notes-editor-wrap' },
        topBar,
        formatBar,
        bodySplitEl,
        footerEl
      );

      const mainEl = h('section', { class: 'notes-main', 'aria-label': 'Note editor' },
        editorWrap,
        emptyEditorEl
      );

      const workspaceEl = h('div', { class: 'notes-workspace' }, sidebarEl, mainEl);
      root.appendChild(workspaceEl);

      /* ---------------- Render Helpers ---------------- */

      function populateBoardFilter() {
        const current = ui.boardFilter;
        clear(filterBoardSel);
        filterBoardSel.append(
          h('option', { value: 'all', text: 'Board: All' }),
          h('option', { value: 'current', text: 'Board: Current' }),
          h('option', { value: 'unassigned', text: 'Board: Unassigned' })
        );
        profilesOf().forEach(p => {
          filterBoardSel.appendChild(h('option', { value: p.id, text: `${p.emoji ? p.emoji + ' ' : ''}${p.name}` }));
        });
        filterBoardSel.value = current;
      }

      function populateNoteBoardSelect(note) {
        clear(boardSelect);
        boardSelect.appendChild(h('option', { value: '', text: '⌂ No Board' }));
        profilesOf().forEach(p => {
          boardSelect.appendChild(h('option', { value: p.id, text: `${p.emoji ? p.emoji + ' ' : ''}${p.name}` }));
        });
        boardSelect.value = note?.boardId || '';
      }

      function renderColorPopover(note) {
        clear(colorPopover);
        (HB.constants.NOTE_COLORS || ['']).forEach(hex => {
          colorPopover.appendChild(h('button', {
            type: 'button',
            className: `notes-color-swatch${(note?.color || '') === hex ? ' selected' : ''}${hex ? '' : ' is-none'}`,
            style: hex ? { background: hex } : undefined,
            title: hex ? `Color ${hex}` : 'Default',
            'aria-label': hex ? `Color ${hex}` : 'Default color',
            text: hex ? '' : '✕',
            onclick: () => {
              ui.colorMenuOpen = false;
              colorPopover.hidden = true;
              if (!note) return;
              commitNotes(s => {
                const target = s.settings.notes.find(n => n.id === note.id);
                if (target) {
                  target.color = hex;
                  target.updatedAt = Date.now();
                }
              });
              renderWorkspace();
            }
          }));
        });
      }

      function renderModeSwitch() {
        clear(modeGroup);
        const mode = settingsOf().notesMode || 'split';
        const defs = [
          { id: 'write', label: 'Write' },
          { id: 'split', label: 'Split' },
          { id: 'preview', label: 'Preview' }
        ];
        defs.forEach(d => {
          modeGroup.appendChild(h('button', {
            type: 'button',
            className: `notes-mode-btn${mode === d.id ? ' active' : ''}`,
            'aria-pressed': String(mode === d.id),
            text: d.label,
            onclick: () => {
              commitNotes(s => { s.settings.notesMode = d.id; });
              syncModeState();
            }
          }));
        });
      }

      function syncModeState() {
        const mode = settingsOf().notesMode || 'split';
        bodySplitEl.className = `notes-body mode-${mode}`;
        formatBar.hidden = mode === 'preview';
        renderModeSwitch();
        const note = activeNote();
        if (note && mode !== 'write') renderPreview(note);
      }

      function syncSidebarState() {
        const open = settingsOf().notesSidebarOpen !== false;
        workspaceEl.classList.toggle('is-sidebar-collapsed', !open);
        btnToggleSidebar.classList.toggle('active', !open);
        btnToggleSidebar.setAttribute('aria-expanded', String(open));
      }

      function renderViewTabs(counts) {
        clear(viewTabsEl);
        const activeView = settingsOf().notesView || 'all';
        const defs = [
          { id: 'all', label: 'All', count: counts.all },
          { id: 'pinned', label: '★ Pinned', count: counts.pinned },
          { id: 'daily', label: '📅 Daily', count: counts.daily }
        ];
        defs.forEach(def => {
          viewTabsEl.appendChild(h('button', {
            type: 'button',
            role: 'tab',
            'aria-selected': String(activeView === def.id),
            className: `notes-view-tab${activeView === def.id ? ' active' : ''}`,
            onclick: () => {
              commitNotes(s => { s.settings.notesView = def.id; });
              renderSidebarList();
            }
          },
            h('span', { text: def.label }),
            h('span', { class: 'notes-tab-count', text: String(def.count) })
          ));
        });
      }

      function renderTagStrip(allTags) {
        clear(tagStripEl);
        if (!allTags.length) {
          tagStripEl.hidden = true;
          return;
        }
        tagStripEl.hidden = false;
        tagStripEl.appendChild(h('button', {
          type: 'button',
          className: `todo-tag-pill${!ui.tagFilter ? ' active' : ''}`,
          text: 'All',
          onclick: () => { ui.tagFilter = ''; renderSidebarList(); }
        }));
        allTags.forEach(tag => {
          tagStripEl.appendChild(h('button', {
            type: 'button',
            className: `todo-tag-pill${ui.tagFilter === tag ? ' active' : ''}`,
            text: `#${tag}`,
            onclick: () => {
              ui.tagFilter = ui.tagFilter === tag ? '' : tag;
              renderSidebarList();
            }
          }));
        });
      }

      function renderSidebarList() {
        const s = settingsOf();
        const notes = notesOf();
        sortSel.value = s.notesSort || 'updated';

        const result = M.queryNotes(notes, {
          view: s.notesView || 'all',
          sort: s.notesSort || 'updated',
          boardFilter: ui.boardFilter,
          activeProfileId: s.activeProfileId,
          tagFilter: ui.tagFilter,
          search: ui.search
        });

        ctx.setBadge?.(notes.length ? String(notes.length) : '');
        renderViewTabs(result.counts);
        renderTagStrip(result.allTags);

        clear(noteListEl);
        if (!result.items.length) {
          noteListEl.appendChild(h('div', {
            class: 'notes-list-empty',
            text: notes.length ? 'No notes match your filters.' : 'No notes yet. Click + New or 📅 Today.'
          }));
          return;
        }

        const current = activeNote();
        const profiles = profilesOf();
        result.items.forEach(note => {
          const isActive = current && current.id === note.id;
          const board = note.boardId ? profiles.find(p => p.id === note.boardId) : null;
          const tags = M.getNoteTags(note).slice(0, 3);
          const stats = M.computeStats(note.content);

          const card = h('button', {
            type: 'button',
            role: 'option',
            'aria-selected': String(!!isActive),
            className: `notes-card${isActive ? ' active' : ''}${note.color ? ' has-color' : ''}`,
            style: note.color ? { '--note-accent': note.color } : undefined,
            onclick: () => selectNote(note.id)
          },
            h('div', { class: 'notes-card-top' },
              h('span', { class: 'notes-card-title' },
                note.pinned ? h('span', { class: 'notes-card-pin', title: 'Pinned', text: '★' }) : null,
                note.color ? h('span', { class: 'notes-card-dot', style: { background: note.color } }) : null,
                h('span', { text: M.displayTitle(note) })
              ),
              h('span', { class: 'notes-card-time', text: M.formatRelativeTime(note.updatedAt) })
            ),
            h('div', { class: 'notes-card-snippet', text: M.extractSnippet(note) }),
            (board || stats.tasksTotal || tags.length) ? h('div', { class: 'notes-card-meta' },
              stats.tasksTotal ? h('span', {
                className: `notes-meta-pill${stats.tasksDone === stats.tasksTotal ? ' is-done' : ''}`,
                text: `☑ ${stats.tasksDone}/${stats.tasksTotal}`
              }) : null,
              board ? h('span', { className: 'notes-meta-pill', text: `${board.emoji ? board.emoji + ' ' : ''}${board.name}` }) : null,
              ...tags.map(t => h('span', { className: 'notes-meta-pill is-tag', text: `#${t}` }))
            ) : null
          );
          noteListEl.appendChild(card);
        });
      }

      function openOrCreateWikiTarget(targetTitle, resolved) {
        if (resolved) {
          selectNote(resolved.id);
          return;
        }
        const newNote = createNote({ title: targetTitle, content: `# ${targetTitle}\n\n` }, { focus: 'editor' });
        toast(`Created "${M.displayTitle(newNote)}"`);
      }

      function renderPreview(note) {
        clear(previewPane);
        if (!note) return;
        const content = note.content || '';
        if (!content.trim()) {
          previewPane.appendChild(h('p', { class: 'notes-preview-empty', text: 'Nothing to preview yet. Start writing in Markdown…' }));
          return;
        }
        previewPane.appendChild(MD.renderMarkdown(content, {
          notes: notesOf(),
          resolveWikiNote: M.resolveWikiNote,
          onToggleTask: (lineIndex, checked) => {
            const updated = MD.toggleTaskLine(note.content, lineIndex, checked);
            if (updated === note.content) return;
            if (editorArea.value !== updated) editorArea.value = updated;
            mutateEditorContent(updated);
          },
          onOpenWikiLink: openOrCreateWikiTarget,
          onClickTag: tag => {
            ui.tagFilter = ui.tagFilter === tag ? '' : tag;
            if (settingsOf().notesSidebarOpen === false) {
              commitNotes(s => { s.settings.notesSidebarOpen = true; });
              syncSidebarState();
            }
            renderSidebarList();
          }
        }));
      }

      function renderBacklinks(note) {
        clear(backlinksEl);
        if (!note) {
          backlinksEl.hidden = true;
          return;
        }
        const links = M.findBacklinks(note, notesOf());
        if (!links.length) {
          backlinksEl.hidden = true;
          return;
        }
        backlinksEl.hidden = false;
        backlinksEl.appendChild(h('span', { class: 'notes-backlinks-label', text: `Linked from (${links.length}):` }));
        links.forEach(src => {
          backlinksEl.appendChild(h('button', {
            type: 'button',
            className: 'notes-backlink-chip',
            text: `↗ ${M.displayTitle(src)}`,
            onclick: () => selectNote(src.id)
          }));
        });
      }

      function renderTagsFooter(note) {
        clear(tagsFooterEl);
        if (!note) return;
        const manualSet = new Set(note.tags || []);
        const allTags = M.getNoteTags(note);

        allTags.forEach(tag => {
          const isManual = manualSet.has(tag);
          tagsFooterEl.appendChild(h('span', { className: 'notes-footer-tag' },
            h('button', {
              type: 'button',
              className: 'notes-footer-tag-btn',
              title: `Filter by #${tag}`,
              text: `#${tag}`,
              onclick: () => {
                ui.tagFilter = ui.tagFilter === tag ? '' : tag;
                renderSidebarList();
              }
            }),
            isManual ? h('button', {
              type: 'button',
              className: 'notes-footer-tag-x',
              title: `Remove #${tag}`,
              text: '✕',
              onclick: () => {
                commitNotes(s => {
                  const target = s.settings.notes.find(n => n.id === note.id);
                  if (target) {
                    target.tags = (target.tags || []).filter(t => t !== tag);
                    target.updatedAt = Date.now();
                  }
                });
                renderTagsFooter(note);
                renderSidebarList();
              }
            }) : null
          ));
        });

        const addTagInput = h('input', {
          type: 'text',
          className: 'notes-add-tag-input',
          placeholder: '+ tag',
          'aria-label': 'Add tag to note',
          onkeydown: e => {
            if (e.key === 'Enter' || e.key === ',') {
              e.preventDefault();
              const clean = addTagInput.value.replace(/^#/, '').toLowerCase().trim();
              addTagInput.value = '';
              if (!clean) return;
              commitNotes(s => {
                const target = s.settings.notes.find(n => n.id === note.id);
                if (target && !(target.tags || []).includes(clean)) {
                  target.tags = [...(target.tags || []), clean];
                  target.updatedAt = Date.now();
                }
              });
              renderTagsFooter(note);
              renderSidebarList();
            }
          }
        });
        tagsFooterEl.appendChild(addTagInput);
      }

      function renderStats(note) {
        if (!note) {
          statsEl.textContent = '';
          return;
        }
        const st = M.computeStats(note.content);
        const parts = [`${st.words}w`, `${st.chars}c`];
        if (st.readingMinutes) parts.push(`${st.readingMinutes}m read`);
        if (st.tasksTotal) parts.push(`☑ ${st.tasksDone}/${st.tasksTotal}`);
        const rel = M.formatRelativeTime(note.updatedAt);
        if (rel) parts.push(`Updated ${rel}`);
        statsEl.textContent = parts.join(' · ');
      }

      function renderEditor(note) {
        if (!note) {
          editorWrap.hidden = true;
          emptyEditorEl.hidden = false;
          return;
        }
        editorWrap.hidden = false;
        emptyEditorEl.hidden = true;

        if (document.activeElement !== titleInput) {
          titleInput.value = note.title || '';
        }
        if (document.activeElement !== editorArea) {
          editorArea.value = note.content || '';
        }

        btnPin.classList.toggle('active', !!note.pinned);
        btnPin.title = note.pinned ? 'Unpin note' : 'Pin note';
        btnColor.style.background = note.color || 'transparent';
        btnColor.classList.toggle('is-empty', !note.color);
        renderColorPopover(note);
        populateNoteBoardSelect(note);
        syncModeState();
        renderPreview(note);
        renderBacklinks(note);
        renderTagsFooter(note);
        renderStats(note);
      }

      function renderWorkspace() {
        populateBoardFilter();
        syncSidebarState();
        renderSidebarList();
        renderEditor(activeNote());
      }

      /* ---------------- Popover & Event Listeners ---------------- */

      const onDocClick = () => {
        if (ui.templateMenuOpen) {
          ui.templateMenuOpen = false;
          templateMenu.hidden = true;
        }
        if (ui.colorMenuOpen) {
          ui.colorMenuOpen = false;
          colorPopover.hidden = true;
        }
      };
      document.addEventListener('click', onDocClick);

      const unsubNotes = store.on('notes', () => {
        if (!suppressStoreSync) renderWorkspace();
      });
      const unsubProfiles = store.on('profiles', renderWorkspace);

      renderWorkspace();

      return () => {
        clearTimeout(saveTimer);
        store.save();
        document.removeEventListener('click', onDocClick);
        unsubNotes();
        unsubProfiles();
      };
    }
  });
})();
