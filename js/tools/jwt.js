/* JWT Inspector */
(function () {
  const HB = (window.HB = window.HB || {});
  const { h } = HB.dom;
  const { setOutput, copyButton } = HB.tools.ui;

  function formatClaimDate(sec, label, showStatus) {
    if (typeof sec !== 'number' || !Number.isFinite(sec)) return '';
    const d = new Date(sec * 1000);
    if (Number.isNaN(d.getTime())) return `\n${label}: invalid timestamp (${sec})`;
    const status = showStatus ? ` (${Date.now() > d.getTime() ? 'EXPIRED' : 'ACTIVE'})` : '';
    return `\n${label}: ${d.toISOString()}${status}`;
  }

  /** Pure: decode a JWT into a printable report. Throws on malformed input. */
  function inspect(raw) {
    const parts = raw.trim().split('.');
    if (parts.length < 2 || parts.length > 3) throw new Error('Invalid JWT format (expected header.payload[.sig])');
    const header = HB.encoding.base64UrlToJson(parts[0]);
    const payload = HB.encoding.base64UrlToJson(parts[1]);

    let meta = '';
    if (payload && typeof payload === 'object') {
      meta += formatClaimDate(payload.iat, 'iat', false);
      meta += formatClaimDate(payload.nbf, 'nbf', false);
      meta += formatClaimDate(payload.exp, 'exp', true);
    }
    return `HEADER:\n${JSON.stringify(header, null, 2)}\n\nPAYLOAD:\n${JSON.stringify(payload, null, 2)}${meta}`;
  }

  HB.tools.register({
    id: 'jwt',
    title: 'JWT Inspector',
    icon: '◈',
    group: 'developer',

    render(root) {
      const input = h('textarea', { class: 'ws-textarea', placeholder: 'Paste JWT token (header.payload.signature)...' });
      const output = h('div', { class: 'dev-output', 'aria-live': 'polite' });
      setOutput(output, 'Decoded header, payload, and exp/iat timestamps appear here...', { placeholder: true });

      function run() {
        try { setOutput(output, inspect(input.value)); }
        catch (err) { setOutput(output, 'JWT Decode Error: ' + err.message, { error: true }); }
      }

      root.append(
        h('div', { class: 'dev-grid' },
          h('div', null,
            input,
            h('div', { class: 'dev-controls' },
              h('button', { type: 'button', class: 'btn btn-sm btn-primary', text: 'Inspect Payload', onclick: run })
            )
          ),
          h('div', null,
            output,
            h('div', { class: 'dev-controls' }, copyButton(output, 'Copy Output', 'Decoded JWT copied'))
          )
        )
      );
    }
  });
})();
