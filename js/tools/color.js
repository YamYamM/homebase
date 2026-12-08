/* Color & WCAG Contrast Checker */
(function () {
  const HB = (window.HB = window.HB || {});
  const { h } = HB.dom;
  const { setOutput } = HB.tools.ui;

  function normalizeHex(raw) {
    const clean = String(raw || '').trim().replace(/^#/, '');
    const full = clean.length === 3 ? clean.split('').map(c => c + c).join('') : clean;
    if (!/^[0-9a-f]{6}$/i.test(full)) return null;
    return '#' + full.toLowerCase();
  }

  function hexToRgb(hex) {
    const norm = normalizeHex(hex);
    if (!norm) return null;
    const n = parseInt(norm.slice(1), 16);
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
      return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * rs + 0.7152 * gs + 0.0722 * bs;
  }

  function contrastRatio(rgb1, rgb2) {
    const l1 = luminance(rgb1), l2 = luminance(rgb2);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  }

  function createColorControl(label, initial, onChange) {
    const picker = h('input', { type: 'color', value: initial, class: 'dev-color-picker' });
    const hexInput = h('input', { type: 'text', class: 'form-control dev-w-md', value: initial });
    picker.oninput = () => { hexInput.value = picker.value; onChange(); };
    hexInput.oninput = () => {
      const norm = normalizeHex(hexInput.value);
      if (norm) picker.value = norm;
      onChange();
    };
    return {
      el: h('label', { class: 'dev-inline-label' }, label, picker, hexInput),
      getHex: () => normalizeHex(hexInput.value),
      getRaw: () => hexInput.value,
      setHex(val) {
        hexInput.value = val;
        const norm = normalizeHex(val);
        if (norm) picker.value = norm;
      }
    };
  }

  HB.tools.register({
    id: 'color',
    title: 'Color & Contrast',
    icon: '◐',
    group: 'developer',

    render(root, ctx) {
      const preview = h('div', {
        class: 'dev-color-preview',
        text: 'Sample text preview — The quick brown fox jumps over the lazy dog.'
      });
      const output = h('div', { class: 'dev-output', 'aria-live': 'polite' });

      const fgCtrl = createColorControl('Text:', '#eef2f8', update);
      const bgCtrl = createColorControl('Background:', '#0b0e14', update);

      function update() {
        const fgNorm = fgCtrl.getHex();
        const bgNorm = bgCtrl.getHex();
        if (!fgNorm || !bgNorm) {
          setOutput(output, 'Enter valid 3- or 6-digit HEX colors.', { error: true });
          return;
        }
        const fg = hexToRgb(fgNorm);
        const bg = hexToRgb(bgNorm);
        const hslFg = rgbToHsl(fg);
        const ratio = contrastRatio(fg, bg);
        const aaNormal = ratio >= 4.5 ? 'PASS' : 'FAIL';
        const aaaNormal = ratio >= 7 ? 'PASS' : 'FAIL';
        const aaLarge = ratio >= 3 ? 'PASS' : 'FAIL';

        preview.style.color = fgNorm;
        preview.style.background = bgNorm;
        setOutput(output,
          `Foreground: ${fgNorm.toUpperCase()}  |  rgb(${fg.r}, ${fg.g}, ${fg.b})  |  hsl(${hslFg.h}, ${hslFg.s}%, ${hslFg.l}%)\n` +
          `Background: ${bgNorm.toUpperCase()}  |  rgb(${bg.r}, ${bg.g}, ${bg.b})\n` +
          `Contrast Ratio: ${ratio.toFixed(2)}:1\n` +
          `WCAG AA (Normal 4.5:1): ${aaNormal}  |  WCAG AA (Large 3:1): ${aaLarge}  |  WCAG AAA (7:1): ${aaaNormal}`
        );
      }

      update();

      root.append(
        h('div', { class: 'dev-controls dev-controls-top' },
          fgCtrl.el,
          bgCtrl.el,
          h('button', {
            type: 'button', class: 'btn btn-sm', text: 'Swap',
            onclick: () => {
              const tmp = fgCtrl.getRaw();
              fgCtrl.setHex(bgCtrl.getRaw());
              bgCtrl.setHex(tmp);
              update();
            }
          }),
          h('button', {
            type: 'button', class: 'btn btn-sm', text: 'Copy CSS',
            onclick: () => {
              const fgNorm = fgCtrl.getHex();
              const bgNorm = bgCtrl.getHex();
              if (!fgNorm || !bgNorm) { ctx.dom.toast('Fix invalid HEX colors first'); return; }
              ctx.dom.copyText(`color: ${fgNorm}; background: ${bgNorm};`, 'CSS copied');
            }
          })
        ),
        preview,
        output
      );
    }
  });
})();
