// What Marginalia learns from you. Everything here stays on this computer: this file never sends anything.
// The record can hold whole sentences from unpublished work, so it must never be put in the public repository.
export const MAX_CHARS = 1500000, HIDE_AFTER = 5;
const ACTIONS = { accept: 'Accepted', ignore: 'Ignored', undo: 'Undone', dictionary: 'Added to dictionary', rewrite: 'Rewrite accepted', missed: 'Missed mistake' };
export const actionName = a => ACTIONS[a] || a;
const rid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
export const empty = () => ({ v: 1, device: rid(), events: [], tally: {}, over: {}, own: [] });
const words = s => (s.match(/[\p{L}\p{N}][\p{L}\p{N}'’\-.,%]*/gu) || []).length;

/* ---------- Sentences ---------- */
const ABBR = /(?:\b(?:al|spp?|subsp|var|pv|cv|Figs?|Eqs?|Refs?|Nos?|vs|cf|ca|approx|Dr|Prof|e\.g|i\.e|etc)|(?:^|[\s(])[A-Z])\.$/;
export function sentences(text) {
  const out = []; let from = 0;
  const push = to => { const s = text.slice(from, to), lead = s.length - s.trimStart().length; if (s.trim()) out.push({ start: from + lead, text: s.trim() }); from = to; };
  for (const m of text.matchAll(/[.?!]["'”’)\]]*\s+(?=["'“‘(\[]?[A-Z0-9])/g)) if (m[0][0] !== '.' || !ABBR.test(text.slice(from, m.index + 1))) push(m.index + m[0].length);
  push(text.length);
  return out;
}
export function sentenceAt(text, start, length = 0) {
  const hit = sentences(text).filter(s => s.start < start + Math.max(1, length) && s.start + s.text.length > start);
  return hit.map(s => s.text).join(' ');
}

/* ---------- Record ---------- */
export function add(rec, e) { const x = { id: rid(), t: new Date().toISOString(), ...e }; rec.events.push(x); return x.id; }
// Keeps the record well inside the space Word gives an add-in. Oldest entries go first.
export function trim(rec, max = MAX_CHARS) {
  let size = JSON.stringify(rec).length, n = 0;
  while (size > max && n < rec.events.length) size -= JSON.stringify(rec.events[n++]).length + 1;
  if (n) rec.events.splice(0, n);
  return n;
}
export const hash = s => { let a = 5381, b = 52711; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = (a * 33) ^ c; b = (b * 31) ^ c; } return ((a >>> 0).toString(36) + (b >>> 0).toString(36)); };
export const week = (d = new Date()) => { const x = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())); x.setUTCDate(x.getUTCDate() - (x.getUTCDay() + 6) % 7); return x.toISOString().slice(0, 10); };
const cell = rec => { const t = rec.tally[rec.device] = rec.tally[rec.device] || {}, w = week(); return t[w] = t[w] || { w: 0, f: {} }; };
// Counts a finished sentence once: its words, and the mistakes found in it.
export function countSentence(rec, seen, s, groups) {
  const h = hash(s); if (seen.has(h)) return false;
  seen.add(h); const c = cell(rec); c.w += words(s); groups.forEach(g => c.f[g] = (c.f[g] || 0) + 1); return true;
}
export function notAMistake(rec, group) { const c = cell(rec); if (c.f[group]) c.f[group]--; }

/* ---------- Learning ---------- */
export function groups(rec) {
  const g = new Map();
  for (const e of rec.events) {
    if (!e.group || !['accept', 'ignore', 'undo'].includes(e.a)) continue;
    const x = g.get(e.group) || { group: e.group, accepted: 0, rejected: 0, recent: 0, no: new Set() }; g.set(e.group, x);
    if (e.a === 'accept') x.accepted++; else x.rejected++;
    const o = rec.over[e.group]; if (o && o.since && e.t <= o.since) continue;   // you asked to see these again: start afresh
    if (e.a === 'accept') x.recent++; else x.no.add((e.original || '').toLowerCase());
  }
  return g;
}
// A type is hidden after you turn down 5 different suggestions of it and accept almost none. Spelling is never hidden.
export function hidden(rec) {
  const out = new Set();
  for (const x of groups(rec).values()) if (!['Spelling', 'My own checks'].includes(x.group) && x.no.size >= HIDE_AFTER && x.recent * 4 <= x.no.size) out.add(x.group);
  return out;
}
export function frequent(rec) {
  const n = {}; for (const t of Object.values(rec.tally)) for (const c of Object.values(t)) for (const k in c.f) n[k] = (n[k] || 0) + c.f[k];
  return n;
}
// This week against all earlier weeks, per 1,000 words.
export function trends(rec, now = week()) {
  const a = { w: 0, f: {} }, b = { w: 0, f: {} };
  for (const t of Object.values(rec.tally)) for (const [w, c] of Object.entries(t)) { const x = w >= now ? a : b; x.w += c.w; for (const k in c.f) x.f[k] = (x.f[k] || 0) + c.f[k]; }
  const enough = a.w >= 300 && b.w >= 300, all = frequent(rec);
  return { words: a.w + b.w, enough, list: Object.keys(all).filter(k => all[k] > 0).sort((x, y) => all[y] - all[x]).map(k => {
    const thisWeek = a.w ? (a.f[k] || 0) / a.w * 1000 : 0, before = b.w ? (b.f[k] || 0) / b.w * 1000 : 0;
    return { group: k, total: all[k], thisWeek, before, change: !enough ? '' : thisWeek < before * .8 ? 'down' : thisWeek > before * 1.25 ? 'up' : 'same' };
  }) };
}
export function commonFixes(rec) {
  const n = new Map();
  for (const e of rec.events) if (e.a === 'accept' && e.original && e.replacement != null && e.original.length < 60) { const k = e.original.toLowerCase() + '\n' + e.replacement.toLowerCase(), x = n.get(k) || { original: e.original, replacement: e.replacement, n: 0 }; x.n++; n.set(k, x); }
  return [...n.values()].filter(x => x.n > 1).sort((a, b) => b.n - a.n);
}
export function ownLints(rec, text) {
  const out = [];
  for (const o of rec.own) { const esc = o.wrong.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
    for (const m of text.matchAll(new RegExp(`(?<![\\p{L}\\p{N}])${esc}(?![\\p{L}\\p{N}])`, 'giu'))) { if (m[0] === o.right) continue;
      const r = /^[A-Z]/.test(m[0]) && /^[a-z]/.test(o.right) ? o.right[0].toUpperCase() + o.right.slice(1) : o.right;
      out.push({ start: m.index, original: m[0], suggestions: [r], type: 'Grammar', group: 'My own checks', message: 'You asked Marginalia to watch for this.', source: 'own' }); } }
  return out;
}
// The only part of the record that can go to Google, and only if you switch it on.
export function styleNotes(rec) {
  const fixes = commonFixes(rec).slice(0, 12), ex = rec.events.filter(e => e.a === 'rewrite' && e.replacement).slice(-3).map(e => { let t = ''; for (const s of sentences(e.replacement)) { if (t && t.length + s.text.length > 350) break; t += (t ? ' ' : '') + s.text; } return t.slice(0, 500); });
  const no = [...hidden(rec)].filter(g => g !== 'My own checks');
  return [fixes.length && 'Wording the author prefers:\n' + fixes.map(f => `- "${f.replacement}" rather than "${f.original}"`).join('\n'),
    no.length && 'Kinds of change the author usually turns down:\n' + no.map(g => '- ' + g).join('\n'),
    ex.length && 'Sentences the author accepted, as examples of style only:\n' + ex.map(t => '- ' + t).join('\n')].filter(Boolean).join('\n\n');
}

/* ---------- Feedback file ---------- */
const MARK = '===== DATA FOR MARGINALIA (do not edit below this line) =====';
export function toFile(rec, extra = {}) {
  const t = trends(rec), day = e => e.t.slice(0, 10);
  const line = e => [`${day(e)}  ${actionName(e.a)}${e.group ? '  [' + e.group + ']' : e.goal ? `  [${e.goal}${e.of > 1 ? `, version ${e.version} of ${e.of}` : ''}]` : ''}`,
    e.a !== 'rewrite' && e.original && `  Words: ${e.original}${e.replacement != null ? ' -> ' + (e.replacement || '(deleted)') : ''}`, e.a === 'rewrite' && '  Before: ' + e.original, e.a === 'rewrite' && '  After: ' + e.replacement, e.sentence && '  Sentence: ' + e.sentence, e.note && '  Note: ' + e.note].filter(Boolean).join('\n');
  return ['MARGINALIA FEEDBACK', '', 'This file contains whole sentences from your documents, which may be unpublished.', 'Read it before you share it, and do not put it in a public place such as GitHub.', 'Your Gemini key is not in it.', '',
    'MOST COMMON MISTAKES', ...(t.list.length ? t.list.slice(0, 20).map(x => `${x.total}  ${x.group}`) : ['None counted yet.']), '', 'RECORDS', '', ...rec.events.slice().reverse().map(e => line(e) + '\n'), MARK, JSON.stringify({ marginalia: 1, rec, ...extra })].join('\n');
}
const str = (x, n = 6000) => typeof x === 'string' ? x.slice(0, n) : undefined, okKey = k => !['__proto__', 'constructor', 'prototype'].includes(k) && k.length < 300;
export function fromFile(text) {
  const i = text.lastIndexOf(MARK); let j;
  try { j = JSON.parse(text.slice(i < 0 ? 0 : i + MARK.length).trim()); } catch {}
  if (!j || j.marginalia !== 1 || !j.rec || !Array.isArray(j.rec.events)) throw new Error('This is not a complete Marginalia feedback file.');
  const rec = empty(); rec.device = '';
  for (const e of j.rec.events) if (e && ACTIONS[e.a] && str(e.id) && !isNaN(Date.parse(e.t))) { const x = { id: str(e.id, 40), t: new Date(e.t).toISOString(), a: e.a }; for (const k of ['type', 'group', 'original', 'replacement', 'sentence', 'source', 'goal', 'doc', 'note']) if (str(e[k]) !== undefined) x[k] = str(e[k]); for (const k of ['version', 'of']) if (Number.isInteger(e[k])) x[k] = e[k]; rec.events.push(x); }
  for (const [d, t] of Object.entries(j.rec.tally || {})) if (okKey(d)) for (const [w, c] of Object.entries(t || {})) if (/^\d{4}-\d\d-\d\d$/.test(w) && c && c.w >= 0) { const f = {}; for (const [k, n] of Object.entries(c.f || {})) if (okKey(k) && n > 0) f[k] = Math.floor(n); (rec.tally[d] = rec.tally[d] || {})[w] = { w: Math.floor(c.w), f }; }
  for (const [k, o] of Object.entries(j.rec.over || {})) if (okKey(k) && o && str(o.since, 40)) rec.over[k] = { since: o.since };
  for (const o of Array.isArray(j.rec.own) ? j.rec.own : []) if (o && str(o.wrong, 200) && str(o.right, 200) !== undefined) rec.own.push({ wrong: str(o.wrong, 200), right: str(o.right, 200) });
  const list = x => Array.isArray(x) ? x.filter(w => str(w)).map(w => w.slice(0, 300)) : [];
  return { rec, dictionary: list(j.dictionary), ignored: list(j.ignored), seen: list(j.seen) };
}
// Importing the same file twice changes nothing.
export function merge(rec, other) {
  const have = new Set(rec.events.map(e => e.id)), fresh = other.events.filter(e => !have.has(e.id));
  rec.events = [...rec.events, ...fresh].sort((a, b) => a.t < b.t ? -1 : 1);
  for (const [d, t] of Object.entries(other.tally)) for (const [w, c] of Object.entries(t)) { const m = rec.tally[d] = rec.tally[d] || {}, x = m[w] = m[w] || { w: 0, f: {} }; x.w = Math.max(x.w, c.w); for (const k in c.f) x.f[k] = Math.max(x.f[k] || 0, c.f[k]); }
  rec.over = { ...other.over, ...rec.over };
  for (const o of other.own) if (!rec.own.some(x => x.wrong.toLowerCase() === o.wrong.toLowerCase())) rec.own.push(o);
  return fresh.length;
}
