/* Unit & Timezone Converter */
(function () {
  const HB = (window.HB = window.HB || {});
  const { h } = HB.dom;

  const ZONES = ['UTC', 'America/New_York', 'America/Los_Angeles', 'Europe/London', 'Europe/Istanbul', 'Asia/Tokyo'];
  const FACTORS = {
    KB: 1e3, MB: 1e6, GB: 1e9,
    KiB: 1024, MiB: 1024 ** 2, GiB: 1024 ** 3
  };

  function buildPxRemSection() {
    const basePx = h('input', { type: 'number', class: 'form-control dev-w-sm', value: 16, min: 1 });
    const pxInput = h('input', { type: 'number', class: 'form-control dev-w-md', value: 24 });
    const remInput = h('input', { type: 'number', class: 'form-control dev-w-md', value: 1.5, step: '0.125' });

    const getBase = () => Math.max(1, Number(basePx.value) || 16);
    pxInput.oninput = () => { remInput.value = +(Number(pxInput.value) / getBase()).toFixed(4); };
    remInput.oninput = () => { pxInput.value = +(Number(remInput.value) * getBase()).toFixed(2); };
    basePx.oninput = pxInput.oninput;

    return h('div', { class: 'form-group' },
      h('label', { text: 'CSS px ↔ rem' }),
      h('div', { class: 'dev-controls dev-controls-tight' },
        pxInput, h('span', { text: 'px  =' }), remInput, h('span', { text: 'rem' }),
        h('span', { class: 'status-text', text: '(base:' }), basePx, h('span', { class: 'status-text', text: 'px)' })
      )
    );
  }

  function buildDataSizeSection() {
    const sizeVal = h('input', { type: 'number', class: 'form-control dev-w-md', value: 1, min: 0 });
    const sizeUnit = h('select', { class: 'select-pill' },
      ['GB', 'MB', 'KB', 'GiB', 'MiB', 'KiB'].map(u => h('option', { value: u, text: u }))
    );
    const sizeOut = h('div', { class: 'dev-output' });

    function updateSize() {
      const val = Math.max(0, Number(sizeVal.value) || 0);
      const bytes = val * FACTORS[sizeUnit.value];
      sizeOut.textContent = Object.entries(FACTORS)
        .map(([u, f]) => `${u}: ${(bytes / f).toFixed(4).replace(/\.?0+$/, '')}`)
        .join('   |   ') + `   |   Bytes: ${Math.round(bytes).toLocaleString()}`;
    }
    sizeVal.oninput = updateSize;
    sizeUnit.onchange = updateSize;
    updateSize();

    return h('div', { class: 'form-group' },
      h('label', { text: 'Data Size Converter' }),
      h('div', { class: 'dev-controls dev-controls-tight' }, sizeVal, sizeUnit),
      sizeOut
    );
  }

  function buildTimezoneSection() {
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

    const el = h('div', { class: 'form-group dev-group-last' },
      h('div', { class: 'dev-section-head' },
        h('label', { text: 'World Timezones' }),
        h('button', { type: 'button', class: 'btn btn-sm', text: 'Refresh', onclick: updateZones })
      ),
      tzOut
    );
    return { el, updateZones };
  }

  let refreshZones = null;

  HB.tools.register({
    id: 'converter',
    title: 'Unit & Timezone',
    icon: '⇄',
    group: 'utilities',

    render(root) {
      const tz = buildTimezoneSection();
      refreshZones = tz.updateZones;
      root.append(buildPxRemSection(), buildDataSizeSection(), tz.el);
    },

    onOpen() {
      if (refreshZones) refreshZones();
    }
  });
})();
