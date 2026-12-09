/* dom.js — small DOM helpers shared by every feature and tool. */
(function () {
  const HB = (window.HB = window.HB || {});

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
  const byId = id => document.getElementById(id);

  /**
   * Hyperscript-style element builder.
   *   h('button', { class: 'btn', onclick: fn, dataset: { id: 1 } }, 'Label', childNode)
   * Props: class/className, text, style (string|object), dataset, on<event> handlers,
   * anything else is set as a property when the element has it, otherwise as an attribute.
   * Children: strings, numbers, nodes, arrays; null/false/undefined are skipped.
   */
  function h(tag, props, ...children) {
    const el = document.createElement(tag);
    Object.entries(props || {}).forEach(([key, value]) => {
      if (value === null || value === undefined || value === false) return;
      if (key === 'class' || key === 'className') el.className = value;
      else if (key === 'text') el.textContent = value;
      else if (key === 'style') {
        if (typeof value === 'string') el.style.cssText = value;
        else Object.assign(el.style, value);
      } else if (key === 'dataset') Object.assign(el.dataset, value);
      else if (key.startsWith('on') && typeof value === 'function') el.addEventListener(key.slice(2).toLowerCase(), value);
      else if (key in el) el[key] = value;
      else el.setAttribute(key, value === true ? '' : value);
    });
    appendChildren(el, children);
    return el;
  }

  function appendChildren(parent, children) {
    children.flat(Infinity).forEach(child => {
      if (child === null || child === undefined || child === false) return;
      parent.appendChild(child instanceof Node ? child : document.createTextNode(String(child)));
    });
  }

  function clear(node) { node.replaceChildren(); return node; }

  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

  let uidSeq = 0;
  function uid(prefix) {
    uidSeq = (uidSeq + 1) % 1000000;
    return `${prefix}-${Date.now()}-${uidSeq.toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  }

  function debounce(fn, ms = 150) {
    let timer = null;
    const debounced = (...args) => {
      clearTimeout(timer);
      timer = setTimeout(() => { timer = null; fn(...args); }, ms);
    };
    debounced.cancel = () => { clearTimeout(timer); timer = null; };
    return debounced;
  }

  /* Toast */
  let toastTimer = null;
  function toast(message, action = null) {
    const el = byId('toast');
    if (!el) return;
    clear(el);
    el.appendChild(document.createTextNode(message));
    if (action && action.label && typeof action.onClick === 'function') {
      el.appendChild(h('button', {
        type: 'button',
        class: 'toast-action',
        text: action.label,
        onclick: () => {
          clearTimeout(toastTimer);
          el.classList.remove('show');
          action.onClick();
        }
      }));
    }
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), action ? 5000 : 2600);
  }

  function fallbackCopy(text) {
    try {
      const ta = h('textarea', {
        value: text,
        'aria-hidden': 'true',
        style: 'position:fixed;top:-9999px;left:-9999px;opacity:0;'
      });
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return !!ok;
    } catch {
      return false;
    }
  }

  function copyText(text, message) {
    const str = String(text ?? '');
    const report = ok => {
      if (ok) { if (message) toast(message); }
      else toast('Could not copy to clipboard');
      return ok;
    };
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      return navigator.clipboard.writeText(str)
        .then(() => report(true))
        .catch(() => report(fallbackCopy(str)));
    }
    return Promise.resolve(report(fallbackCopy(str)));
  }

  function download(filename, text, mime) {
    const url = URL.createObjectURL(new Blob([text], { type: mime }));
    const a = h('a', { href: url, download: filename });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  /* Modals: static `.modal-backdrop` elements toggled with the `open` class. */
  const focusReturnMap = new Map();
  let modalClickBound = false;
  let pendingDialogCancel = null;

  function ensureModalListeners() {
    if (modalClickBound) return;
    modalClickBound = true;
    document.addEventListener('click', e => {
      if (e.target.classList?.contains('modal-backdrop') && e.target.classList.contains('open')) {
        if (e.target.id === 'confirmModal' || e.target.id === 'alarmRingingModal') return; // explicit action required
        modal.close(e.target.id);
      }
    });
  }

  const modal = {
    open(id) {
      ensureModalListeners();
      const backdrop = byId(id);
      if (!backdrop) return;
      if (document.activeElement instanceof HTMLElement) focusReturnMap.set(id, document.activeElement);
      backdrop.classList.add('open');
      backdrop.setAttribute('aria-hidden', 'false');
    },
    close(id) {
      if (id === 'confirmModal' && pendingDialogCancel) {
        const cancel = pendingDialogCancel;
        pendingDialogCancel = null;
        cancel();
        return;
      }
      const backdrop = byId(id);
      if (!backdrop) return;
      backdrop.classList.remove('open');
      backdrop.setAttribute('aria-hidden', 'true');
      const prev = focusReturnMap.get(id);
      focusReturnMap.delete(id);
      if (prev && prev.isConnected) prev.focus();
      HB.events.emit('modal:closed', id);
    },
    closeTop() {
      const open = $$('.modal-backdrop.open');
      if (!open.length) return false;
      const top = open[open.length - 1];
      modal.close(top.id);
      return true;
    },
    closeAll: () => $$('.modal-backdrop.open').forEach(el => modal.close(el.id))
  };

  /**
   * In-app themed dialog (replaces native confirm/alert).
   * buttons: [{ label, value, className }]
   */
  function dialog({ title = 'Confirm', message = '', input = null, buttons = [{ label: 'Cancel', value: false }, { label: 'OK', value: true, className: 'btn-primary' }] }) {
    if (pendingDialogCancel) {
      const prevCancel = pendingDialogCancel;
      pendingDialogCancel = null;
      prevCancel();
    }
    return new Promise(resolve => {
      byId('confirmModalTitle').textContent = title;
      const msgEl = byId('confirmModalMessage');
      msgEl.textContent = message;
      let inputEl = null;
      if (input) {
        inputEl = h('input', {
          type: 'text',
          class: 'form-control',
          style: 'margin-top:10px;',
          placeholder: input.placeholder || '',
          value: input.value || ''
        });
        msgEl.appendChild(inputEl);
      }
      const actions = clear(byId('confirmModalActions'));
      const backdrop = byId('confirmModal');
      const closeBtn = byId('closeConfirmModal');
      let settled = false;

      const finish = value => {
        if (settled) return;
        settled = true;
        if (pendingDialogCancel === cancel) pendingDialogCancel = null;
        backdrop.removeEventListener('click', onBackdrop);
        if (closeBtn) closeBtn.onclick = null;
        backdrop.classList.remove('open');
        backdrop.setAttribute('aria-hidden', 'true');
        const prev = focusReturnMap.get('confirmModal');
        focusReturnMap.delete('confirmModal');
        if (prev && prev.isConnected) prev.focus();
        HB.events.emit('modal:closed', 'confirmModal');
        resolve(inputEl && value ? inputEl.value.trim() : value);
      };

      const cancel = () => finish(null);
      pendingDialogCancel = cancel;

      const onBackdrop = e => { if (e.target === backdrop) finish(null); };
      backdrop.addEventListener('click', onBackdrop);
      if (closeBtn) closeBtn.onclick = () => finish(null);

      if (inputEl) {
        inputEl.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); finish(true); } });
      }

      buttons.forEach((btn, idx) => {
        const el = h('button', {
          type: 'button',
          class: `btn ${btn.className || ''}`.trim(),
          text: btn.label,
          onclick: () => finish(btn.value)
        });
        actions.appendChild(el);
        if (!inputEl && idx === buttons.length - 1) setTimeout(() => el.focus(), 0);
      });

      modal.open('confirmModal');
      if (inputEl) setTimeout(() => inputEl.focus(), 0);
    });
  }

  HB.dom = { $, $$, byId, h, clear, clamp, uid, debounce, toast, copyText, download, modal, dialog };
})();
