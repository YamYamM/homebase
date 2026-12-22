/* shortcutModal.js — the Add / Edit Shortcut dialog. */
(function () {
  const HB = (window.HB = window.HB || {});
  const { h, byId, clear, toast, modal } = HB.dom;
  const { normalizeUrl } = HB.url;
  const { SWATCHES, EMOJIS, NEW_CATEGORY_OPTION } = HB.constants;
  const state = () => HB.store.state;

  const FETCH_DEBOUNCE_MS = 650;

  // Unsaved edits while the dialog is open.
  const draft = { iconData: '', color: SWATCHES[0] };
  let fetchTimer = null;
  let fetchSeq = 0;

  const field = id => byId(id);
  const emojiValue = () => field('scEmoji').value.trim();

  function cancelPendingFetch() {
    clearTimeout(fetchTimer);
    fetchTimer = null;
    fetchSeq += 1;
  }

  /* ---------------- Open ---------------- */

  function open(shortcutId = null, presetCategoryId = null) {
    cancelPendingFetch();
    const existing = shortcutId ? state().shortcuts.find(s => s.id === shortcutId) : null;
    byId('customIconAccordion').open = false;
    fillCategorySelect();
    byId('inlineNewCatGroup').style.display = 'none';

    byId('shortcutModalTitle').textContent = existing ? 'Edit Shortcut' : 'Add Shortcut';
    byId('editShortcutId').value = existing ? existing.id : '';
    field('scUrl').value = existing ? existing.url : '';
    field('scTitle').value = existing ? existing.title : '';
    field('scDesc').value = existing ? (existing.desc || '') : '';
    field('scTarget').value = existing ? (existing.target || 'default') : 'default';
    field('scEmoji').value = existing ? (existing.emoji || '') : '';

    const defaultCat = state().categories.find(c => c.isDefault) || state().categories[0];
    field('scCategory').value = existing ? existing.categoryId : (presetCategoryId || (defaultCat ? defaultCat.id : ''));

    draft.iconData = existing ? (existing.iconData || '') : '';
    draft.color = existing ? (existing.color || SWATCHES[0]) : SWATCHES[0];

    renderSwatches();
    renderEmojiPicks();
    updatePreview(existing ? (draft.iconData ? 'Cached offline icon' : 'Ready') : 'Enter a URL to auto-fetch website icon');
    modal.open('shortcutModal');
    field('scUrl').focus();
  }

  function fillCategorySelect() {
    const select = clear(field('scCategory'));
    state().categories.forEach(c => select.appendChild(h('option', { value: c.id, text: `${c.emoji ? c.emoji + ' ' : ''}${c.name}` })));
    select.appendChild(h('option', { value: NEW_CATEGORY_OPTION, text: '+ New Category...' }));
  }

  /* ---------------- Preview ---------------- */

  function updatePreview(statusMessage) {
    const preview = clear(byId('modalIconPreview'));
    const title = field('scTitle').value.trim();
    const url = field('scUrl').value.trim();
    const emoji = emojiValue();

    byId('modalPreviewTitle').textContent = title || url || 'New Shortcut';
    if (statusMessage) byId('iconFetchStatus').textContent = statusMessage;

    preview.style.background = draft.iconData && !emoji ? 'var(--bg-input)' : draft.color;
    preview.style.color = 'var(--accent-fg)';

    if (emoji) {
      preview.textContent = emoji;
      preview.style.fontSize = '1.25rem';
      byId('customIconSummary').textContent = `Emoji (${emoji})`;
    } else if (draft.iconData) {
      preview.appendChild(h('img', { src: draft.iconData }));
      byId('customIconSummary').textContent = 'Cached Favicon';
    } else {
      preview.textContent = HB.icons.getMonogram(title, url);
      preview.style.fontSize = '1rem';
      byId('customIconSummary').textContent = 'Monogram + Color';
    }
  }

  function renderSwatches() {
    const wrap = clear(byId('colorSwatches'));
    SWATCHES.forEach(hex => wrap.appendChild(h('button', {
      type: 'button',
      class: `swatch ${draft.color === hex ? 'selected' : ''}`,
      style: { background: hex },
      onclick: () => { draft.color = hex; renderSwatches(); updatePreview(); }
    })));
  }

  function renderEmojiPicks() {
    const wrap = clear(byId('emojiQuickPicks'));
    const current = emojiValue();
    EMOJIS.forEach(emoji => wrap.appendChild(h('button', {
      type: 'button',
      class: `emoji-btn ${current === emoji ? 'selected' : ''}`,
      text: emoji,
      onclick: () => { field('scEmoji').value = current === emoji ? '' : emoji; renderEmojiPicks(); updatePreview(); }
    })));
  }

  /* ---------------- Icon fetching ---------------- */

  async function fetchIcon(force = false) {
    const url = field('scUrl').value.trim();
    if (!url) return;
    const normalized = normalizeUrl(url);
    if (!normalized) {
      updatePreview('Enter a valid http(s) URL');
      return;
    }
    if (!field('scTitle').value.trim()) {
      try {
        const host = new URL(normalized).hostname.replace(/^www\./, '');
        field('scTitle').value = host.split('.')[0].replace(/^./, c => c.toUpperCase());
      } catch {}
    }
    const seq = ++fetchSeq;
    updatePreview('Fetching website icon...');
    const dataUrl = await HB.icons.fetchFavicon(normalized, force);
    if (seq !== fetchSeq) return; // stale response after modal closed or URL changed
    if (dataUrl) {
      draft.iconData = dataUrl;
      updatePreview(dataUrl.startsWith('data:') ? 'Website icon cached offline' : 'Website icon loaded');
    } else {
      updatePreview('Using monogram badge fallback');
    }
  }

  async function uploadIcon(event) {
    const file = event.target.files[0];
    if (!file) return;
    try {
      draft.iconData = await HB.icons.resizeImageFile(file);
      field('scEmoji').value = '';
      updatePreview('Custom image cached offline');
    } catch {
      toast('Could not read that image');
    }
  }

  /* ---------------- Save ---------------- */

  function createInlineCategory() {
    const input = byId('inlineNewCatName');
    const name = input.value.trim();
    if (!name) return;
    const category = HB.categories.add({ name, color: SWATCHES[state().categories.length % SWATCHES.length] });
    input.value = '';
    fillCategorySelect();
    field('scCategory').value = category.id;
    byId('inlineNewCatGroup').style.display = 'none';
    toast(`Category "${category.name}" created`);
  }

  function save(event) {
    event.preventDefault();
    const id = byId('editShortcutId').value;
    const url = normalizeUrl(field('scUrl').value);
    if (!url) {
      toast('Please enter a valid http(s), mailto, or tel URL');
      field('scUrl').focus();
      return;
    }
    let categoryId = field('scCategory').value;
    if (categoryId === NEW_CATEGORY_OPTION) categoryId = state().categories[0].id;

    const values = {
      url,
      title: field('scTitle').value.trim() || url,
      categoryId,
      desc: field('scDesc').value.trim(),
      target: field('scTarget').value,
      emoji: emojiValue(),
      iconData: draft.iconData,
      color: draft.color
    };

    const savedId = id || HB.dom.uid('sc');
    if (!id) HB.boardCanvas?.prepareFlip?.({ addedId: `sc-${savedId}` });
    HB.store.update(s => {
      const index = s.shortcuts.findIndex(sc => sc.id === id);
      if (id && index > -1) {
        s.shortcuts[index] = { ...s.shortcuts[index], ...values };
      } else {
        const created = { id: savedId, ...values };
        HB.widgets?.assignShortcutSlot?.(s, created);
        s.shortcuts.push(created);
      }
    }, ['shortcuts']);

    if (values.iconData) HB.store.saveIcon(savedId, values.iconData);
    else if (id) HB.store.deleteIcon(savedId);

    toast(id ? 'Shortcut updated' : 'Shortcut added');
    modal.close('shortcutModal');
  }

  function init() {
    field('scUrl').addEventListener('input', () => {
      clearTimeout(fetchTimer);
      fetchTimer = setTimeout(() => fetchIcon(false), FETCH_DEBOUNCE_MS);
    });
    field('scTitle').addEventListener('input', () => updatePreview());
    field('scEmoji').addEventListener('input', () => { renderEmojiPicks(); updatePreview(); });
    field('scUploadIcon').addEventListener('change', uploadIcon);
    field('scCategory').addEventListener('change', e => {
      byId('inlineNewCatGroup').style.display = e.target.value === NEW_CATEGORY_OPTION ? 'block' : 'none';
    });

    byId('btnFetchIconNow').onclick = () => fetchIcon(true);
    byId('btnClearIcon').onclick = () => {
      cancelPendingFetch();
      draft.iconData = '';
      field('scEmoji').value = '';
      renderEmojiPicks();
      updatePreview('Icon cleared — using monogram');
    };
    byId('btnCreateInlineCat').onclick = createInlineCategory;
    byId('shortcutForm').onsubmit = save;
    byId('closeShortcutModal').onclick = () => modal.close('shortcutModal');
    byId('cancelShortcutModal').onclick = () => modal.close('shortcutModal');
    HB.events.on('modal:closed', closedId => {
      if (closedId === 'shortcutModal') cancelPendingFetch();
    });
  }

  HB.shortcutModal = { open };
  HB.app.register('shortcutModal', init, { defer: true });
})();
