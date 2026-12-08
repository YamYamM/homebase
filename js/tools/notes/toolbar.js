/* notes/toolbar.js — Markdown formatting toolbar builder for Notes. */
(function () {
  const HB = (window.HB = window.HB || {});
  const { h } = HB.dom;
  const MD = HB.notesMarkdown;

  function buildFormatBar(getEditor, onChange) {
    const buttons = [
      { label: 'B', title: 'Bold (Cmd/Ctrl+B)', cls: 'is-bold', run: () => MD.wrapSelection(getEditor(), '**', '**', 'bold', onChange) },
      { label: 'I', title: 'Italic (Cmd/Ctrl+I)', cls: 'is-italic', run: () => MD.wrapSelection(getEditor(), '*', '*', 'italic', onChange) },
      { label: 'S', title: 'Strikethrough (Cmd/Ctrl+Shift+X)', cls: 'is-strike', run: () => MD.wrapSelection(getEditor(), '~~', '~~', 'text', onChange) },
      { label: 'H2', title: 'Heading', run: () => MD.toggleLinePrefix(getEditor(), '## ', onChange) },
      { label: '☑', title: 'Checklist item', run: () => MD.toggleLinePrefix(getEditor(), '- [ ] ', onChange) },
      { label: '•', title: 'Bullet list', run: () => MD.toggleLinePrefix(getEditor(), '- ', onChange) },
      { label: '“', title: 'Blockquote', run: () => MD.toggleLinePrefix(getEditor(), '> ', onChange) },
      { label: '<>', title: 'Inline code (Cmd/Ctrl+E)', run: () => MD.wrapSelection(getEditor(), '`', '`', 'code', onChange) },
      { label: '```', title: 'Code block', run: () => MD.wrapSelection(getEditor(), '\n```\n', '\n```\n', 'code', onChange) },
      { label: '🔗', title: 'Markdown link', run: () => MD.wrapSelection(getEditor(), '[', '](https://)', 'link text', onChange) },
      { label: '[[]]', title: 'Wiki link to another note', run: () => MD.wrapSelection(getEditor(), '[[', ']]', 'Note Title', onChange) }
    ];

    return h('div', { class: 'notes-format-bar' },
      buttons.map(btn => h('button', {
        type: 'button',
        className: `notes-fmt-btn${btn.cls ? ' ' + btn.cls : ''}`,
        title: btn.title,
        text: btn.label,
        onclick: btn.run
      }))
    );
  }

  HB.notesToolbar = { buildFormatBar };
})();
