// The same interface as word.js, for trying the tool in a browser without Word.
export function pageAdapter(el, sample) {
  let n = 0;
  const make = t => { const p = document.createElement('p'); p.dataset.id = 'p' + ++n; p.textContent = t; return p; };
  el.replaceChildren(...sample.map(make));
  const ps = () => { [...el.childNodes].forEach(x => { if (x.nodeType === 3 && x.data.trim()) x.replaceWith(make(x.data)); }); const seen = new Set(); return [...el.children].map(p => { if (!p.dataset.id || seen.has(p.dataset.id)) p.dataset.id = 'p' + ++n; seen.add(p.dataset.id); return p; }); };
  const get = id => ps().find(p => p.dataset.id === id), as = p => ({ id: p.dataset.id, text: p.textContent });
  const range = (p, a, len) => { const r = document.createRange(), w = document.createTreeWalker(p, 4); let pos = 0, x, on = false; while ((x = w.nextNode())) { const e = pos + x.data.length; if (!on && a < e) { r.setStart(x, a - pos); on = true; } if (on && a + len <= e) { r.setEnd(x, a + len - pos); return r; } pos = e; } return null; };
  const marks = new Map(), hl = typeof Highlight !== 'undefined' && CSS.highlights;
  const paint = () => { if (!hl) return; const g = {}; for (const [id, ls] of marks) { const p = get(id); if (p) for (const l of ls) { const r = range(p, l.start, l.original.length); if (r) (g[l.type.replace(/\W/g, '')] = g[l.type.replace(/\W/g, '')] || []).push(r); } } CSS.highlights.clear(); for (const k in g) CSS.highlights.set('m-' + k, new Highlight(...g[k])); };
  let last = null;
  document.addEventListener('selectionchange', () => { const s = getSelection(); if (s.rangeCount && el.contains(s.anchorNode)) last = s.getRangeAt(0).cloneRange(); });
  return {
    kind: 'page', ready: true, marks: true, markProblem: '',
    all: async () => ps().map(as),
    selected: async () => { const l = ps(), s = last ? l.filter(p => last.intersectsNode(p)) : []; return (s.length ? s : l.slice(0, 1)).map(as); },
    selection: async () => { const p = last && ps().find(x => x.contains(last.startContainer)); return { text: last ? last.toString() : '', around: p ? p.textContent : '' }; },
    one: async ids => ids.map(id => { const p = get(id); return { id, text: p ? p.textContent : null }; }),
    apply: async (id, edits) => { const p = get(id); let t = p.textContent; for (const e of [...edits].sort((a, b) => b.start - a.start)) { if (t.slice(e.start, e.start + e.original.length) !== e.original) throw new Error('This paragraph changed since it was checked. Check again first.'); t = t.slice(0, e.start) + e.replacement + t.slice(e.start + e.original.length); } p.textContent = t; return t; },
    show: async (id, s) => { const p = get(id); if (!p) return; const i = s ? p.textContent.indexOf(s) : -1, r = i >= 0 ? range(p, i, s.length) : null; if (r) { const q = getSelection(); q.removeAllRanges(); q.addRange(r); } p.scrollIntoView({ block: 'center' }); },
    how: 'underline',
    mark: async (id, l) => { marks.set(id, l); paint(); return true; },
    unmark: async () => { marks.clear(); paint(); },
    cursor: async () => { const p = last && ps().find(x => x.contains(last.startContainer)); if (!p) return null; const r = document.createRange(); r.setStart(p, 0); r.setEnd(last.startContainer, last.startOffset); const at = r.toString().length; return { id: p.dataset.id, at, to: at + last.toString().length, many: !p.contains(last.endContainer) }; },
    watch: async ({ changed, moved }) => { document.addEventListener('selectionchange', () => { const s = getSelection(); if (s.rangeCount && el.contains(s.anchorNode)) moved(); }); el.addEventListener('input', () => { const s = getSelection(), p = ps().find(x => x.contains(s.anchorNode)); if (p) { marks.delete(p.dataset.id); paint(); changed([p.dataset.id]); } }); },
    notItalic: async list => list.filter(x => { const p = get(x.id), r = p && range(p, x.start, x.name.length); return r && !(r.startContainer.parentElement.closest('i')); }),
    italicize: async list => { let k = 0; for (const x of [...list].sort((a, b) => b.start - a.start)) { const p = get(x.id), r = p && range(p, x.start, x.name.length); if (r) { const i = document.createElement('i'); r.surroundContents(i); k++; } } return k; },
  };
}
