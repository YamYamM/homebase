/* Color & WCAG Contrast Checker */
(function () {
  const HB = window.HB;
  const { h } = HB.dom;

  function hexToRgb(hex) {
    const clean = hex.replace('#', '');
    const full = clean.length === 3 ? clean.split('').map(c => c + c).join('') : clean;
    if (!/^[0-9a-f]{6}$/i.test(full)) return null;
    const n = parseInt(full, 16);
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
  }

  function rgbToHsl({ r, g, b }) {
    const rn = r / 255, gn = g / 255, bn = b / 255;
    const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn);
    let hVal = 0, s = 0;
    const l = (max + min) / 2;
    if (max !== min) {
      const d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      if (max === rn) hVal = (gn - bn) / d + (gn < bn ? 6 : 0);
      else if (max === gn) hVal = (bn - rn) / d + 2;
      else hVal = (rn - gn) / d + 4;
      hVal /= 6;
    }
    return { h: Math.round(hVal * 360), s: Math.round(s * 100), l: Math.round(l * 100) };
  }

  function luminance({ r, g, b }) {
    const [rs, gs, bs] = [r, g, b].map(v => {
      const s = v / 255;
      return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * rs + 0.7152 * gs + 0.0722 * bs;
  }

  function contrastRatio(rgb1, rgb2) {
    const l1 = luminance(rgb1), l2 = luminance(rgb2);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  }

  HB.tools.register({
    id: 'color',
    title: 'Color & Contrast',
    icon: '◐',
    group: 'developer',

    render(root, ctx) {
      const fgPicker = h('input', { type: 'color', value: '#eef2f8', style: 'width:44px;height:36px;border:none;background:none;cursor:pointer;' });
      const fgHex = h('input', { type: 'text', class: 'form-control', value: '#eef2f8', style: 'width:110px;' });
      const bgPicker = h('input', { type: 'color', value: '#0b0e14', style: 'width:44px;height:36px;border:none;background:none;cursor:pointer;' });
      const bgHex = h('input', { type: 'text', class: 'form-control', value: '#0b0e14', style: 'width:110px;' });

      const preview = h('div', {
        style: 'padding:16px;border-radius:10px;border:1px solid var(--border);margin-bottom:10px;font-weight:600;',
        text: 'Sample text preview — The quick brown fox jumps over the lazy dog.'
      });
      const output = h('div', { class: 'dev-output' });

      function update() {
        const fg = hexToRgb(fgHex.value);
        const bg = hexToRgb(bgHex.value);
        if (!fg || !bg) {
          output.textContent = 'Enter valid 3- or 6-digit HEX colors.';
          return;
        }
        const hslFg = rgbToHsl(fg);
        const ratio = contrastRatio(fg, bg);
        const aaNormal = ratio >= 4.5 ? 'PASS' : 'FAIL';
        const aaaNormal = ratio >= 7 ? 'PASS' : 'FAIL';
        const aaLarge = ratio >= 3 ? 'PASS' : 'FAIL';

        preview.style.color = fgHex.value;
        preview.style.background = bgHex.value;
        output.textContent =
          `Foreground: ${fgHex.value.toUpperCase()}  |  rgb(${fg.r}, ${fg.g}, ${fg.b})  |  hsl(${hslFg.h}, ${hslFg.s}%, ${hslFg.l}%)\n` +
          `Background: ${bgHex.value.toUpperCase()}  |  rgb(${bg.r}, ${bg.g}, ${bg.b})\n` +
          `Contrast Ratio: ${ratio.toFixed(2)}:1\n` +
          `WCAG AA (Normal 4.5:1): ${aaNormal}  |  WCAG AA (Large 3:1): ${aaLarge}  |  WCAG AAA (7:1): ${aaaNormal}`;
      }

      fgPicker.oninput = () => { fgHex.value = fgPicker.value; update(); };
      fgHex.oninput = () => { if (hexToRgb(fgHex.value) && fgHex.value.length === 7) fgPicker.value = fgHex.value; update(); };
      bgPicker.oninput = () => { bgHex.value = bgPicker.value; update(); };
      bgHex.oninput = () => { if (hexToRgb(bgHex.value) && bgHex.value.length === 7) bgPicker.value = bgHex.value; update(); };
      update();

      root.append(
        h('div', { class: 'dev-controls', style: 'margin-top:0;margin-bottom:10px;' },
          h('label', { style: 'display:flex;align-items:center;gap:6px;font-size:0.8rem;' }, 'Text:', fgPicker, fgHex),
          h('label', { style: 'display:flex;align-items:center;gap:6px;font-size:0.8rem;' }, 'Background:', bgPicker, bgHex),
          h('button', {
            type: 'button', class: 'btn btn-sm', text: 'Swap',
            onclick: () => {
              const tmp = fgHex.value; fgHex.value = bgHex.value; bgHex.value = tmp;
              if (fgHex.value.length === 7) fgPicker.value = fgHex.value;
              if (bgHex.value.length === 7) bgPicker.value = bgHex.value;
              update();
            }
          }),
          h('button', { type: 'button', class: 'btn btn-sm', text: 'Copy CSS', onclick: () => ctx.dom.copyText(`color: ${fgHex.value}; background: ${bgHex.value};`, 'CSS copied') })
        ),
        preview,
        output
      );
    }
  });
})();
