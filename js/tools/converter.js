/* Unit & Timezone Converter */
(function () {
  const HB = window.HB;
  const { h } = HB.dom;

  const ZONES = ['UTC', 'America/New_York', 'America/Los_Angeles', 'Europe/London', 'Europe/Istanbul', 'Asia/Tokyo'];

  HB.tools.register({
    id: 'converter',
    title: 'Unit & Timezone',
    icon: '⇄',
    group: 'utilities',

    render(root) {
      // 1. px <-> rem
      const basePx = h('input', { type: 'number', class: 'form-control', value: 16, min: 1, style: 'width:76px;' });
      const pxInput = h('input', { type: 'number', class: 'form-control', value: 24, style: 'width:96px;' });
      const remInput = h('input', { type: 'number', class: 'form-control', value: 1.5, step: '0.125', style: 'width:96px;' });

      pxInput.oninput = () => {
        const b = Number(basePx.value) || 16;
        remInput.value = +(Number(pxInput.value) / b).toFixed(4);
      };
      remInput.oninput = () => {
        const b = Number(basePx.value) || 16;
        pxInput.value = +(Number(remInput.value) * b).toFixed(2);
      };
      basePx.oninput = pxInput.oninput;

      // 2. Data size converter
      const sizeVal = h('input', { type: 'number', class: 'form-control', value: 1, style: 'width:100px;' });
      const sizeUnit = h('select', { class: 'select-pill' },
        ['GB', 'MB', 'KB', 'GiB', 'MiB', 'KiB'].map(u => h('option', { value: u, text: u }))
      );
      const sizeOut = h('div', { class: 'dev-output' });

      const FACTORS = {
        KB: 1e3, MB: 1e6, GB: 1e9,
        KiB: 1024, MiB: 1024 ** 2, GiB: 1024 ** 3
      };

      function updateSize() {
        const bytes = (Number(sizeVal.value) || 0) * FACTORS[sizeUnit.value];
        sizeOut.textContent = Object.entries(FACTORS)
          .map(([u, f]) => `${u}: ${(bytes / f).toFixed(4).replace(/\.?0+$/, '')}`)
          .join('   |   ') + `   |   Bytes: ${Math.round(bytes).toLocaleString()}`;
      }
      sizeVal.oninput = updateSize;
      sizeUnit.onchange = updateSize;
      updateSize();

      // 3. World timezones
      const tzOut = h('div', { class: 'dev-output' });
      function updateZones() {
        const now = new Date();
        tzOut.textContent = ZONES.map(z => {
          try {
            return `${z.padEnd(22)} ${now.toLocaleString(undefined, { timeZone: z, dateStyle: 'medium', timeStyle: 'short' })}`;
          } catch {
            return `${z.padEnd(22)} unavailable`;
          }
        }).join('\n');
      }
      updateZones();

      root.append(
        h('div', { class: 'form-group' },
          h('label', { text: 'CSS px ↔ rem' }),
          h('div', { class: 'dev-controls', style: 'margin-top:4px;' },
            pxInput, h('span', { text: 'px  =' }), remInput, h('span', { text: 'rem' }),
            h('span', { class: 'status-text', text: '(base:' }), basePx, h('span', { class: 'status-text', text: 'px)' })
          )
        ),
        h('div', { class: 'form-group' },
          h('label', { text: 'Data Size Converter' }),
          h('div', { class: 'dev-controls', style: 'margin-top:4px;margin-bottom:8px;' }, sizeVal, sizeUnit),
          sizeOut
        ),
        h('div', { class: 'form-group', style: 'margin-bottom:0;' },
          h('div', { style: 'display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;' },
            h('label', { style: 'margin:0;', text: 'World Timezones' }),
            h('button', { type: 'button', class: 'btn btn-sm', text: 'Refresh', onclick: updateZones })
          ),
          tzOut
        )
      );
    }
  });
})();
