/*
 * notes/markdown.js — safe DOM-based GitHub Flavored Markdown renderer and
 * editor ergonomics (interactive checklists, copyable code blocks, [[wiki-links]],
 * inline #tags, smart list continuation, and formatting shortcuts).
 */
(function () {
  const HB = (window.HB = window.HB || {});
  const { h, copyText } = HB.dom;

  function isSafeHref(raw) {
    const trimmed = String(raw || '').trim();
    if (!trimmed || !/^(https?:|mailto:)/i.test(trimmed)) return false;
    try {
      const parsed = new URL(trimmed);
      return ['http:', 'https:', 'mailto:'].includes(parsed.protocol);
    } catch {
      return false;
    }
  }

  function trimTrailingUrlPunct(url) {
    return url.replace(/[.,;!?)]+$/, '');
  }

  /** Parse inline Markdown tokens into an array of DOM Nodes (zero innerHTML). */
  function renderInline(text, opts = {}) {
    const str = String(text || '');
    if (!str) return [];

    const { notes = [], resolveWikiNote, onOpenWikiLink, onClickTag } = opts;
    const nodes = [];
    let pos = 0;

    // Ordered inline token regex: code > wiki-link > md-link > bold > strike > italic > bare url > #tag
    const tokenRe = /`([^`\n]+)`|\[\[([^\]|\n]+?)(?:\|([^\]\n]+?))?\]\]|\[([^\]\n]+)\]\(([^)\s]+)\)|\*\*([^*\n]+?)\*\*|__([^_\n]+?)__|~~([^~\n]+?)~~|\*([^*\n]+?)\*|(https?:\/\/[^\s<>()]+)|(^|[\s(\[{])#([a-z][a-z0-9_/-]{0,39})/gi;

    let match;
    while ((match = tokenRe.exec(str)) !== null) {
      const fullIdx = match.index;
      const prefixSpace = match[11] || '';
      const tokenStart = prefixSpace ? fullIdx + prefixSpace.length : fullIdx;

      if (tokenStart > pos) {
        nodes.push(document.createTextNode(str.slice(pos, tokenStart)));
      }

      if (match[1] !== undefined) {
        nodes.push(h('code', { class: 'notes-inline-code', text: match[1] }));
      } else if (match[2] !== undefined) {
        const target = match[2].trim();
        const label = (match[3] || match[2]).trim();
        const resolved = typeof resolveWikiNote === 'function' ? resolveWikiNote(target, notes) : null;
        nodes.push(h('button', {
          type: 'button',
          className: `notes-wiki-link${resolved ? '' : ' is-unresolved'}`,
          title: resolved ? `Open "${target}"` : `Create & open "${target}"`,
          text: label,
          onclick: () => onOpenWikiLink?.(target, resolved)
        }));
      } else if (match[4] !== undefined) {
        const label = match[4];
        const href = match[5];
        if (isSafeHref(href)) {
          nodes.push(h('a', {
            href,
            target: '_blank',
            rel: 'noopener noreferrer',
            className: 'notes-md-link',
            text: label
          }));
        } else {
          nodes.push(document.createTextNode(`${label} (${href})`));
        }
      } else if (match[6] !== undefined || match[7] !== undefined) {
        nodes.push(h('strong', null, ...renderInline(match[6] ?? match[7], opts)));
      } else if (match[8] !== undefined) {
        nodes.push(h('del', null, ...renderInline(match[8], opts)));
      } else if (match[9] !== undefined) {
        nodes.push(h('em', null, ...renderInline(match[9], opts)));
      } else if (match[10] !== undefined) {
        const cleanUrl = trimTrailingUrlPunct(match[10]);
        const trailing = match[10].slice(cleanUrl.length);
        if (isSafeHref(cleanUrl)) {
          nodes.push(h('a', {
            href: cleanUrl,
            target: '_blank',
            rel: 'noopener noreferrer',
            className: 'notes-md-link',
            text: cleanUrl
          }));
          if (trailing) nodes.push(document.createTextNode(trailing));
        } else {
          nodes.push(document.createTextNode(match[10]));
        }
      } else if (match[12] !== undefined) {
        const tag = match[12].replace(/\/+$/, '').toLowerCase();
        nodes.push(h('button', {
          type: 'button',
          className: 'notes-inline-tag',
          title: `Filter by #${tag}`,
          text: `#${tag}`,
          onclick: () => onClickTag?.(tag)
        }));
      }

      pos = match.index + match[0].length;
    }

    if (pos < str.length) {
      nodes.push(document.createTextNode(str.slice(pos)));
    }
    return nodes;
  }

  function splitTableRow(line) {
    let trimmed = line.trim();
    if (trimmed.startsWith('|')) trimmed = trimmed.slice(1);
    if (trimmed.endsWith('|')) trimmed = trimmed.slice(0, -1);
    return trimmed.split('|').map(cell => cell.trim());
  }

  function isTableSeparator(line) {
    if (!line || !line.includes('|')) return false;
    const cells = splitTableRow(line);
    return cells.length > 0 && cells.every(c => /^:?-{2,}:?$/.test(c));
  }

  function parseTableAlignments(line) {
    return splitTableRow(line).map(c => {
      if (c.startsWith(':') && c.endsWith(':')) return 'center';
      if (c.endsWith(':')) return 'right';
      return 'left';
    });
  }

  function isSpecialBlockStart(line, nextLine) {
    if (!line || !line.trim()) return true;
    if (/^[ \t]*(```|~~~)/.test(line)) return true;
    if (/^[ \t]*#{1,6}[ \t]+/.test(line)) return true;
    if (/^[ \t]*([-*_])(\s*\1){2,}[ \t]*$/.test(line)) return true;
    if (/^[ \t]*>/.test(line)) return true;
    if (/^[ \t]*[-*+][ \t]+/.test(line)) return true;
    if (/^[ \t]*\d+\.[ \t]+/.test(line)) return true;
    if (line.includes('|') && isTableSeparator(nextLine)) return true;
    return false;
  }

  /**
   * Render Markdown text into a DocumentFragment using safe DOM creation.
   */
  function renderMarkdown(markdown, opts = {}) {
    const frag = document.createDocumentFragment();
    const lines = String(markdown || '').split(/\r?\n/);
    const { onToggleTask } = opts;

    let i = 0;
    while (i < lines.length) {
      const line = lines[i];

      if (!line.trim()) {
        i += 1;
        continue;
      }

      // 1. Fenced code block (``` or ~~~)
      const fenceMatch = line.match(/^[ \t]*(```|~~~)\s*([a-z0-9_-]+)?/i);
      if (fenceMatch) {
        const fence = fenceMatch[1];
        const lang = (fenceMatch[2] || '').toLowerCase();
        const codeLines = [];
        i += 1;
        while (i < lines.length && !new RegExp(`^[ \\t]*${fence}\\s*$`).test(lines[i])) {
          codeLines.push(lines[i]);
          i += 1;
        }
        if (i < lines.length) i += 1;
        const codeText = codeLines.join('\n');
        const copyBtn = h('button', {
          type: 'button',
          className: 'notes-code-copy',
          text: 'Copy',
          onclick: () => copyText(codeText, 'Code copied')
        });
        frag.appendChild(h('div', { className: 'notes-code-block' },
          h('div', { className: 'notes-code-head' },
            h('span', { className: 'notes-code-lang', text: lang || 'code' }),
            copyBtn
          ),
          h('pre', null, h('code', { text: codeText }))
        ));
        continue;
      }

      // 2. ATX Heading
      const headMatch = line.match(/^[ \t]*(#{1,6})[ \t]+(.+?)\s*#*$/);
      if (headMatch) {
        const level = headMatch[1].length;
        frag.appendChild(h(`h${level}`, { className: 'notes-md-h' }, ...renderInline(headMatch[2], opts)));
        i += 1;
        continue;
      }

      // 3. Horizontal rule
      if (/^[ \t]*([-*_])(\s*\1){2,}[ \t]*$/.test(line)) {
        frag.appendChild(h('hr', { className: 'notes-md-hr' }));
        i += 1;
        continue;
      }

      // 4. GFM Pipe Table
      if (line.includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
        const headers = splitTableRow(line);
        const aligns = parseTableAlignments(lines[i + 1]);
        i += 2;
        const bodyRows = [];
        while (i < lines.length && lines[i].includes('|') && lines[i].trim()) {
          bodyRows.push(splitTableRow(lines[i]));
          i += 1;
        }
        const table = h('table', { className: 'notes-md-table' },
          h('thead', null,
            h('tr', null, headers.map((cell, idx) =>
              h('th', { style: aligns[idx] ? { textAlign: aligns[idx] } : undefined }, ...renderInline(cell, opts))
            ))
          ),
          h('tbody', null, bodyRows.map(row =>
            h('tr', null, headers.map((_, idx) =>
              h('td', { style: aligns[idx] ? { textAlign: aligns[idx] } : undefined }, ...renderInline(row[idx] || '', opts))
            ))
          ))
        );
        frag.appendChild(h('div', { className: 'notes-table-wrap' }, table));
        continue;
      }

      // 5. Blockquote
      if (/^[ \t]*>/.test(line)) {
        const quoteLines = [];
        while (i < lines.length && /^[ \t]*>/.test(lines[i])) {
          quoteLines.push(lines[i].replace(/^[ \t]*>[ \t]?/, ''));
          i += 1;
        }
        const bq = h('blockquote', { className: 'notes-md-quote' });
        bq.appendChild(renderMarkdown(quoteLines.join('\n'), { ...opts, inBlockquote: true }));
        frag.appendChild(bq);
        continue;
      }

      // 6. Unordered / Task list
      if (/^[ \t]*[-*+][ \t]+/.test(line)) {
        const ul = h('ul', { className: 'notes-md-list' });
        while (i < lines.length && /^[ \t]*[-*+][ \t]+/.test(lines[i])) {
          const itemLine = lines[i];
          const taskMatch = itemLine.match(/^([ \t]*)[-*+][ \t]+\[([ xX])\][ \t]*(.*)$/);
          if (taskMatch) {
            const lineIdx = i;
            const checked = taskMatch[2].toLowerCase() === 'x';
            const indent = Math.min(3, Math.floor(taskMatch[1].length / 2));
            const checkbox = h('input', {
              type: 'checkbox',
              className: 'notes-task-check',
              checked,
              disabled: !!opts.inBlockquote,
              onchange: opts.inBlockquote ? undefined : (e => onToggleTask?.(lineIdx, e.target.checked))
            });
            const li = h('li', {
              className: `notes-task-item${checked ? ' is-done' : ''}`,
              style: indent ? { marginLeft: `${indent * 18}px` } : undefined
            },
              h('label', { className: 'notes-task-label' },
                checkbox,
                h('span', { className: 'notes-task-text' }, ...renderInline(taskMatch[3], opts))
              )
            );
            ul.appendChild(li);
          } else {
            const bulletMatch = itemLine.match(/^([ \t]*)[-*+][ \t]+(.*)$/);
            const indent = Math.min(3, Math.floor((bulletMatch?.[1] || '').length / 2));
            ul.appendChild(h('li', {
              style: indent ? { marginLeft: `${indent * 18}px` } : undefined
            }, ...renderInline(bulletMatch ? bulletMatch[2] : itemLine, opts)));
          }
          i += 1;
        }
        frag.appendChild(ul);
        continue;
      }

      // 7. Ordered list
      if (/^[ \t]*\d+\.[ \t]+/.test(line)) {
        const ol = h('ol', { className: 'notes-md-list is-ordered' });
        while (i < lines.length && /^[ \t]*\d+\.[ \t]+/.test(lines[i])) {
          const ordMatch = lines[i].match(/^([ \t]*)\d+\.[ \t]+(.*)$/);
          const indent = Math.min(3, Math.floor((ordMatch?.[1] || '').length / 2));
          ol.appendChild(h('li', {
            style: indent ? { marginLeft: `${indent * 18}px` } : undefined
          }, ...renderInline(ordMatch ? ordMatch[2] : lines[i], opts)));
          i += 1;
        }
        frag.appendChild(ol);
        continue;
      }

      // 8. Paragraph (collect contiguous non-special lines)
      const paraLines = [];
      while (i < lines.length && !isSpecialBlockStart(lines[i], lines[i + 1])) {
        paraLines.push(lines[i]);
        i += 1;
      }
      if (!paraLines.length) {
        paraLines.push(lines[i]);
        i += 1;
      }
      const p = h('p', { className: 'notes-md-p' });
      paraLines.forEach((pLine, idx) => {
        if (idx > 0) p.appendChild(document.createTextNode(' '));
        renderInline(pLine, opts).forEach(n => p.appendChild(n));
      });
      frag.appendChild(p);
    }

    return frag;
  }

  /** Toggle a `- [ ]` / `- [x]` checkbox at a specific 0-based line index. */
  function toggleTaskLine(content, lineIndex, checked) {
    const lines = String(content || '').split(/\r?\n/);
    if (lineIndex < 0 || lineIndex >= lines.length) return content;
    lines[lineIndex] = lines[lineIndex].replace(
      /^([ \t]*[-*+][ \t]+\[)[ xX](\])/,
      `$1${checked ? 'x' : ' '}$2`
    );
    return lines.join('\n');
  }

  /* ---------------- Editor Text Helpers ---------------- */

  function applyValue(textarea, nextValue, selStart, selEnd, onChange) {
    textarea.value = nextValue;
    textarea.focus();
    textarea.setSelectionRange(selStart, selEnd);
    onChange?.(nextValue);
  }

  function wrapSelection(textarea, prefix, suffix = prefix, placeholder = 'text', onChange) {
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const val = textarea.value;
    const selected = val.slice(start, end);
    const inner = selected || placeholder;
    const next = val.slice(0, start) + prefix + inner + suffix + val.slice(end);
    const cursorStart = start + prefix.length;
    const cursorEnd = cursorStart + inner.length;
    applyValue(textarea, next, cursorStart, cursorEnd, onChange);
  }

  function toggleLinePrefix(textarea, prefix, onChange) {
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const val = textarea.value;
    const lineStart = val.lastIndexOf('\n', start - 1) + 1;
    const lineEndIdx = val.indexOf('\n', end);
    const lineEnd = lineEndIdx === -1 ? val.length : lineEndIdx;

    const block = val.slice(lineStart, lineEnd);
    const lines = block.split('\n');
    const allHave = lines.every(l => l.startsWith(prefix));
    const updated = lines.map(l => (allHave ? l.slice(prefix.length) : prefix + l)).join('\n');
    const next = val.slice(0, lineStart) + updated + val.slice(lineEnd);
    applyValue(textarea, next, lineStart, lineStart + updated.length, onChange);
  }

  function handleEditorKeydown(e, textarea, onChange) {
    const mod = e.metaKey || e.ctrlKey;

    if (mod && !e.altKey) {
      const k = e.key.toLowerCase();
      if (k === 'b') { e.preventDefault(); wrapSelection(textarea, '**', '**', 'bold', onChange); return true; }
      if (k === 'i') { e.preventDefault(); wrapSelection(textarea, '*', '*', 'italic', onChange); return true; }
      if (k === 'e') { e.preventDefault(); wrapSelection(textarea, '`', '`', 'code', onChange); return true; }
      if (k === 'x' && e.shiftKey) { e.preventDefault(); wrapSelection(textarea, '~~', '~~', 'strike', onChange); return true; }
    }

    if (e.key === 'Tab') {
      e.preventDefault();
      const start = textarea.selectionStart;
      const end = textarea.selectionEnd;
      const val = textarea.value;
      if (start === end && !e.shiftKey) {
        const next = val.slice(0, start) + '  ' + val.slice(end);
        applyValue(textarea, next, start + 2, start + 2, onChange);
        return true;
      }
      const lineStart = val.lastIndexOf('\n', start - 1) + 1;
      const lineEndIdx = val.indexOf('\n', end);
      const lineEnd = lineEndIdx === -1 ? val.length : lineEndIdx;
      const lines = val.slice(lineStart, lineEnd).split('\n');
      const updated = lines.map(l => e.shiftKey ? l.replace(/^  /, '') : '  ' + l).join('\n');
      const next = val.slice(0, lineStart) + updated + val.slice(lineEnd);
      applyValue(textarea, next, lineStart, lineStart + updated.length, onChange);
      return true;
    }

    if (e.key === 'Enter' && !mod && !e.shiftKey) {
      const start = textarea.selectionStart;
      const end = textarea.selectionEnd;
      if (start !== end) return false;
      const val = textarea.value;
      const lineStart = val.lastIndexOf('\n', start - 1) + 1;
      const lineBeforeCursor = val.slice(lineStart, start);

      const taskMatch = lineBeforeCursor.match(/^([ \t]*)([-*+])[ \t]+\[[ xX]\][ \t]*(.*)$/);
      const bulletMatch = !taskMatch && lineBeforeCursor.match(/^([ \t]*)([-*+])[ \t]+(.*)$/);
      const numMatch = !taskMatch && !bulletMatch && lineBeforeCursor.match(/^([ \t]*)(\d+)\.[ \t]+(.*)$/);

      const match = taskMatch || bulletMatch || numMatch;
      if (!match) return false;

      e.preventDefault();
      const indent = match[1];
      const body = match[3];
      if (!body.trim()) {
        // Pressing Enter on an empty list item clears the marker.
        const next = val.slice(0, lineStart) + val.slice(start);
        applyValue(textarea, next, lineStart, lineStart, onChange);
        return true;
      }

      let continuation = '';
      if (taskMatch) continuation = `\n${indent}${taskMatch[2]} [ ] `;
      else if (bulletMatch) continuation = `\n${indent}${bulletMatch[2]} `;
      else if (numMatch) continuation = `\n${indent}${Number(numMatch[2]) + 1}. `;

      const next = val.slice(0, start) + continuation + val.slice(end);
      const nextCursor = start + continuation.length;
      applyValue(textarea, next, nextCursor, nextCursor, onChange);
      return true;
    }

    return false;
  }

  HB.notesMarkdown = {
    renderMarkdown,
    toggleTaskLine,
    wrapSelection,
    toggleLinePrefix,
    handleEditorKeydown
  };
})();
