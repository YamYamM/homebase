/* JWT Inspector */
(function () {
  const HB = window.HB;
  const { h } = HB.dom;

  /** Pure: decode a JWT into a printable report. Throws on malformed input. */
  function inspect(raw) {
    const parts = raw.trim().split('.');
    if (parts.length < 2) throw new Error('Invalid JWT format (expected header.payload[.sig])');
    const header = HB.encoding.base64UrlToJson(parts[0]);
    const payload = HB.encoding.base64UrlToJson(parts[1]);

    let meta = '';
    if (payload.iat) meta += `\niat: ${new Date(payload.iat * 1000).toISOString()}`;
    if (payload.exp) {
      const expires = new Date(payload.exp * 1000);
      meta += `\nexp: ${expires.toISOString()} (${Date.now() > expires.getTime() ? 'EXPIRED' : 'ACTIVE'})`;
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
      const output = h('div', { class: 'dev-output', text: 'Decoded header, payload, and exp/iat timestamps appear here...' });

      function run() {
        try { output.textContent = inspect(input.value); }
        catch (err) { output.textContent = 'JWT Decode Error: ' + err.message; }
      }

      root.append(
        h('div', { class: 'dev-grid' },
          h('div', null,
            input,
            h('div', { class: 'dev-controls' },
              h('button', { class: 'btn btn-sm btn-primary', text: 'Inspect Payload', onclick: run })
            )
          ),
          h('div', null, output)
        )
      );
    }
  });
})();
