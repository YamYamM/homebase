/* regex-exec.js — shared, self-contained regex matcher. Loaded in the page and (extension mode) inside the regex worker via importScripts. */
(function () {
  const root = typeof self !== 'undefined' ? self : window;
  const HB = (root.HB = root.HB || {});

  /** Pure & self-contained so it can run in a worker (Blob or file) or as a main-thread fallback. */
  HB.regexExec = function execMatches(patternStr, flagsStr, text, maxMatches) {
    const re = new RegExp(patternStr, flagsStr);
    const matches = [];
    let truncated = false;
    const serialize = m => ({
      value: m[0],
      index: m.index,
      captures: m.slice(1),
      groups: m.groups ? Object.assign({}, m.groups) : null
    });
    if (re.global || re.sticky) {
      let m;
      while ((m = re.exec(text)) !== null) {
        if (matches.length >= maxMatches) { truncated = true; break; }
        matches.push(serialize(m));
        if (m[0] === '') {
          const cp = text.codePointAt(re.lastIndex);
          re.lastIndex += (re.unicode && cp !== undefined && cp > 0xffff) ? 2 : 1;
          if (re.lastIndex > text.length) break;
        }
      }
    } else {
      const m = re.exec(text);
      if (m) matches.push(serialize(m));
    }
    return { matches, truncated };
  };
})();
