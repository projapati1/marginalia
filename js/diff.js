// Word-level comparison, used so a rewrite only touches the words that changed.
export const tokens = s => s.match(/\s+|[\p{L}\p{N}]+(?:['’\-][\p{L}\p{N}]+)*|[^\s\p{L}\p{N}]/gu) || [];

// Returns [{type:'same'|'del'|'ins', text}]
export function diff(a, b) {
  const A = tokens(a), B = tokens(b), n = A.length, m = B.length, W = m + 1;
  const L = new Uint16Array((n + 1) * W);
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--)
    L[i * W + j] = A[i] === B[j] ? L[(i + 1) * W + j + 1] + 1 : Math.max(L[(i + 1) * W + j], L[i * W + j + 1]);
  const raw = [];
  let i = 0, j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && A[i] === B[j]) { raw.push(['same', A[i]]); i++; j++; }
    else if (i < n && (j >= m || L[(i + 1) * W + j] >= L[i * W + j + 1])) raw.push(['del', A[i++]]);
    else raw.push(['ins', B[j++]]);
  }
  // A lone space between two changes belongs to the change.
  const out = [];
  let del = '', ins = '';
  const flush = () => { if (del) out.push({ type: 'del', text: del }); if (ins) out.push({ type: 'ins', text: ins }); del = ins = ''; };
  for (let k = 0; k < raw.length; k++) {
    const [t, s] = raw[k];
    if (t === 'del') del += s; else if (t === 'ins') ins += s;
    else if ((del || ins) && /^\s+$/.test(s) && raw[k + 1] && raw[k + 1][0] !== 'same') { del += s; ins += s; }
    else { flush(); const p = out[out.length - 1]; if (p && p.type === 'same') p.text += s; else out.push({ type: 'same', text: s }); }
  }
  flush();
  return out;
}

// Turns a rewrite into small edits: [{start, original, replacement}], never with an empty or blank original.
export function toEdits(a, b) {
  const edits = [];
  let pos = 0, cur = null;
  const close = () => { if (cur) edits.push(cur); cur = null; };
  for (const d of diff(a, b)) {
    if (d.type === 'same') { close(); pos += d.text.length; continue; }
    cur = cur || { start: pos, original: '', replacement: '' };
    if (d.type === 'del') { cur.original += d.text; pos += d.text.length; } else cur.replacement += d.text;
  }
  close();
  const out = [];
  for (const e of edits) {
    if (!e.original.trim()) {            // needs a visible word to hold on to
      const before = a.slice(0, e.start), w = before.match(/\S+\s*$/);
      if (w) { e.start -= w[0].length; e.original = w[0] + e.original; e.replacement = w[0] + e.replacement; }
      else { const f = a.slice(e.start + e.original.length).match(/^\s*\S+/); if (!f) continue; e.original += f[0]; e.replacement += f[0]; }
    }
    const p = out[out.length - 1];
    if (p && p.start + p.original.length > e.start) {  // overlaps the previous one: join them
      const over = p.start + p.original.length - e.start;
      p.original += e.original.slice(over); p.replacement += e.replacement.slice(over);
    } else out.push(e);
  }
  return out;
}

export function applyToText(text, edits) {
  for (const e of [...edits].sort((x, y) => y.start - x.start)) text = text.slice(0, e.start) + e.replacement + text.slice(e.start + e.original.length);
  return text;
}

// Facts a rewrite must not change.
export function factCheck(a, b) {
  const strip = s => s.replace(/[–—]/g, '-');
  const get = (s, re) => (strip(s).match(re) || []).map(x => x.replace(/\s+/g, ' ')).sort();
  const minus = (x, y) => { y = [...y]; return x.filter(v => { const k = y.indexOf(v); if (k < 0) return true; y.splice(k, 1); return false; }); };
  const warn = [];
  const num = /\d+(?:[.,]\d+)*%?/g, cite = /\[\d[\d,\s-]*\]|\([^()]*\b(?:19|20)\d\d[a-z]?[^()]*\)/g;
  const n1 = get(a, num), n2 = get(b, num), gone = minus(n1, n2), added = minus(n2, n1);
  if (gone.length) warn.push('Numbers missing from the rewrite: ' + gone.join(', '));
  if (added.length) warn.push('Numbers not in your text: ' + added.join(', '));
  const c = minus(get(a, cite), get(b, cite));
  if (c.length) warn.push('Citations changed or missing: ' + c.join(' '));
  return warn;
}
export const words = s => (s.match(/[\p{L}\p{N}][\p{L}\p{N}'’\-.,%]*/gu) || []).length;
