/* ui.js — shared UI primitives (color/emoji picker popover, pointer list-drag, board selects). */
(function () {
  const HB = (window.HB = window.HB || {});
  const { byId, h, clear } = HB.dom;

  /* ---- Color & Emoji Picker Popover ---- */
  const activePickers = new Map();
  let pickerOutsideBound = false;

  function ensurePickerOutsideListener() {
    if (pickerOutsideBound) return;
    pickerOutsideBound = true;
    document.addEventListener('pointerdown', e => {
      activePickers.forEach((info, popoverId) => {
        const pop = byId(popoverId);
        if (!pop || !pop.classList.contains('open')) return;
        if (pop.contains(e.target)) return;
        if (info.anchor && info.anchor.contains(e.target)) return;
        closePicker(popoverId);
      });
    });
  }

  function closePicker(popoverId) {
    const pop = byId(popoverId);
    if (pop) {
      pop.classList.remove('open');
      pop.setAttribute('aria-hidden', 'true');
    }
    activePickers.delete(popoverId);
  }

  function openPicker({ popoverId, anchor, mode, current = '', allowClearColor = false, onSelect }) {
    ensurePickerOutsideListener();
    const pop = byId(popoverId);
    if (!pop || !anchor) return;
    const prev = activePickers.get(popoverId);
    if (pop.classList.contains('open') && prev && prev.anchor === anchor && prev.mode === mode) {
      closePicker(popoverId);
      return;
    }

    clear(pop);
    if (mode === 'color') {
      pop.appendChild(h('div', { class: 'cat-picker-header' },
        h('span', { text: 'Choose Color' }),
        allowClearColor && current ? h('button', {
          type: 'button',
          class: 'btn btn-sm',
          text: 'Clear',
          onclick: () => { onSelect(''); closePicker(popoverId); }
        }) : null
      ));
      pop.appendChild(h('div', { class: 'cat-picker-palette' },
        HB.constants.SWATCHES.map(hex => h('button', {
          type: 'button',
          class: `swatch ${(current || '').toLowerCase() === hex.toLowerCase() ? 'selected' : ''}`,
          style: { background: hex },
          title: hex,
          'aria-label': `Color ${hex}`,
          onclick: () => { onSelect(hex); closePicker(popoverId); }
        }))
      ));
    } else {
      pop.appendChild(h('div', { class: 'cat-picker-header' },
        h('span', { text: 'Choose Emoji' }),
        current ? h('button', {
          type: 'button',
          class: 'btn btn-sm',
          text: 'Clear',
          onclick: () => { onSelect(''); closePicker(popoverId); }
        }) : null
      ));
      pop.appendChild(h('div', { class: 'cat-picker-emojis' },
        HB.constants.EMOJIS.map(emoji => h('button', {
          type: 'button',
          class: `emoji-btn ${current === emoji ? 'selected' : ''}`,
          text: emoji,
          onclick: () => { onSelect(current === emoji ? '' : emoji); closePicker(popoverId); }
        }))
      ));
    }

    pop.classList.add('open');
    pop.setAttribute('aria-hidden', 'false');
    const rect = anchor.getBoundingClientRect();
    const popRect = pop.getBoundingClientRect();
    const left = Math.max(12, Math.min(rect.left, window.innerWidth - popRect.width - 12));
    const spaceBelow = window.innerHeight - rect.bottom - 12;
    const top = spaceBelow >= popRect.height || rect.top < popRect.height + 12
      ? rect.bottom + 6
      : rect.top - popRect.height - 6;
    pop.style.left = `${left}px`;
    pop.style.top = `${Math.max(12, top)}px`;
    activePickers.set(popoverId, { anchor, mode });
  }

  /* ---- Pointer List-Reorder Drag-and-Drop ---- */
  function createListDrag({
    axis = 'y',
    threshold = 5,
    itemSelector,
    placeholderClass = 'list-drag-placeholder',
    draggingClass = 'drag-floating',
    bodyClass = 'is-group-dragging',
    getId = el => el.dataset.id,
    onCommit
  }) {
    let active = null;

    function cleanup() {
      if (!active) return;
      const d = active;
      active = null;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      if (d.started) {
        document.body.classList.remove(bodyClass);
        d.el.classList.remove(draggingClass);
        d.el.style.position = '';
        d.el.style.width = '';
        d.el.style.height = '';
        d.el.style.left = '';
        d.el.style.top = '';
        d.el.style.margin = '';
        if (d.placeholder.parentNode) {
          d.placeholder.parentNode.insertBefore(d.el, d.placeholder);
          d.placeholder.remove();
        } else if (d.el.parentNode === document.body) {
          d.el.remove();
        }
      }
    }

    function onMove(e) {
      if (!active) return;
      const dx = e.clientX - active.startX;
      const dy = e.clientY - active.startY;
      if (!active.started) {
        if (Math.hypot(dx, dy) < threshold) return;
        active.started = true;
        const rect = active.el.getBoundingClientRect();
        active.offsetX = e.clientX - rect.left;
        active.offsetY = e.clientY - rect.top;
        active.placeholder = h('div', {
          class: placeholderClass,
          style: { width: `${rect.width}px`, height: `${rect.height}px` }
        });
        active.container.insertBefore(active.placeholder, active.el);
        document.body.appendChild(active.el);
        active.el.classList.add(draggingClass);
        active.el.style.position = 'fixed';
        active.el.style.width = `${rect.width}px`;
        active.el.style.height = `${rect.height}px`;
        active.el.style.margin = '0';
        document.body.classList.add(bodyClass);
      }

      if (axis === 'x') {
        active.el.style.left = `${e.clientX - active.offsetX}px`;
        active.el.style.top = `${active.originTop}px`;
      } else {
        active.el.style.left = `${e.clientX - active.offsetX}px`;
        active.el.style.top = `${e.clientY - active.offsetY}px`;
      }

      const siblings = [...active.container.querySelectorAll(itemSelector)].filter(n => n !== active.el);
      let insertBefore = null;
      for (const sib of siblings) {
        const r = sib.getBoundingClientRect();
        const mid = axis === 'x' ? r.left + r.width / 2 : r.top + r.height / 2;
        const pos = axis === 'x' ? e.clientX : e.clientY;
        if (pos < mid) { insertBefore = sib; break; }
      }
      if (insertBefore) active.container.insertBefore(active.placeholder, insertBefore);
      else active.container.appendChild(active.placeholder);
    }

    function onUp() {
      if (!active) return;
      const d = active;
      const wasStarted = d.started;
      const container = d.container;
      cleanup();
      if (wasStarted && typeof onCommit === 'function') {
        const orderedIds = [...container.querySelectorAll(itemSelector)].map(getId).filter(Boolean);
        onCommit(orderedIds);
      }
    }

    return {
      start(e, el, container) {
        if (e.button !== 0) return;
        cleanup();
        const rect = el.getBoundingClientRect();
        active = {
          el,
          container: container || el.parentElement,
          startX: e.clientX,
          startY: e.clientY,
          originTop: rect.top,
          offsetX: 0,
          offsetY: 0,
          started: false,
          placeholder: null
        };
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
        window.addEventListener('pointercancel', onUp);
      },
      cancel: cleanup,
      isActive: () => !!active && active.started
    };
  }

  /* ---- Board <select> Populator ---- */
  function populateBoardSelect(selectEl, {
    profiles = [],
    includeFilters = false,
    unassignedLabel = 'No board',
    currentValue = ''
  } = {}) {
    if (!selectEl) return currentValue;
    clear(selectEl);
    const valid = new Set();
    if (includeFilters) {
      [
        ['all', 'All boards'],
        ['current', 'Current board'],
        ['unassigned', 'Unassigned']
      ].forEach(([val, text]) => {
        valid.add(val);
        selectEl.appendChild(h('option', { value: val, text }));
      });
    } else {
      valid.add('');
      selectEl.appendChild(h('option', { value: '', text: unassignedLabel }));
    }
    profiles.forEach(p => {
      valid.add(p.id);
      const label = p.emoji ? `${p.emoji} ${p.name}` : p.name;
      selectEl.appendChild(h('option', { value: p.id, text: label }));
    });
    const next = valid.has(currentValue) ? currentValue : (includeFilters ? 'all' : '');
    selectEl.value = next;
    return next;
  }

  /* ---- Color Contrast & Inline SVG Icons ---- */
  function contrastTextColor(hex) {
    const clean = String(hex || '').replace('#', '');
    if (clean.length !== 6) return '';
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return '';
    return (0.299 * r + 0.587 * g + 0.114 * b) > 150 ? '#0b1120' : '#ffffff';
  }

  const SVG_NS = 'http://www.w3.org/2000/svg';
  const hasIcon = name => Boolean(byId(`hb-icon-${name}`));
  function icon(name, className = '') {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('class', className ? `hb-icon ${className}` : 'hb-icon');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    const use = document.createElementNS(SVG_NS, 'use');
    use.setAttribute('href', `#hb-icon-${name}`);
    svg.appendChild(use);
    return svg;
  }

  HB.ui = { openPicker, closePicker, createListDrag, populateBoardSelect, contrastTextColor, icon, hasIcon };
})();
