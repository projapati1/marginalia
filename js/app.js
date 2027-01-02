import { academicLints, dropOverlaps, fillEmpty, isLabel, isScienceToken, speciesIn, DICTIONARY } from './rules.js';
import { diff, toEdits, factCheck, words } from './diff.js';
import { refIndex, abbreviations, citations, firstUse, searchSentences } from './paper.js';
import { statistics } from './stats.js';
import { keywords, searchPubMed } from './pubmed.js';
import * as gemini from './gemini.js';
import * as H from './habits.js';
import { wordAdapter } from './word.js';
import { pageAdapter } from './page.js';

const $ = id => document.getElementById(id);
const h = (tag, props, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids.filter(k => k != null)); return e; };
const KINDS = ['Spelling', 'Grammar', 'Clarity', 'Tone', 'Science', 'Stock phrase'];
const store = { get(k, d) { try { const v = localStorage.getItem('marginalia.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } }, set(k, v) { try { localStorage.setItem('marginalia.' + k, JSON.stringify(v)); } catch {} } };
const set = Object.assign({ doc: 'article', track: true, key: '', plan: 'free', model: '', models: [], auto: false, record: true, adapt: true, first: true, teach: false, show: true, english: 'American' }, store.get('settings', {}));
const save = () => store.set('settings', set);
let dict = store.get('dictionary', []), ignored = new Set(store.get('ignored', []));
let doc, order = [], filter = '', shown = 60, skipFrom = null, busy = false;
const texts = new Map(), lints = new Map(), deep = new Map();
/* ---------- Habits: what you accept and ignore, kept on this computer ---------- */
// Read fresh before every change, because another Word window may have written to it.
let rec = null, hide = new Set(), often = {};
const loadRec = () => { const r = store.get('habits', null); return r && r.v === 1 && Array.isArray(r.events) ? r : rec || H.empty(); };
const getSeen = () => new Set((store.get('habits.seen', '') || '').split(' ').filter(Boolean));
const putSeen = s => store.set('habits.seen', [...s].slice(-20000).join(' '));
const learnt = () => { hide = set.adapt ? H.hidden(rec) : new Set(); often = H.frequent(rec); };
function keep(fn) {
  rec = loadRec(); const out = fn(rec); H.trim(rec);
  const put = () => { try { localStorage.setItem('marginalia.habits', JSON.stringify(rec)); return true; } catch { return false; } };
  if (!put()) { H.trim(rec, JSON.stringify(rec).length / 2); if (!put()) console.error('The record could not be saved.'); }
  learnt(); return out;
}
rec = loadRec(); learnt();
const recentFixes = [];
const log = e => { if (set.record) return keep(r => H.add(r, { doc: set.doc, ...e })); };
const lintsIn = (id, s) => (lints.get(id) || []).filter(l => l.start < s.start + s.text.length && l.start + l.original.length > s.start).map(l => l.group);
function logLint(a, l, id, text, replacement) {
  if (!set.record) return;
  const sentence = H.sentenceAt(text, l.start, l.original.length), base = { a, type: l.type, group: l.group, original: l.original, sentence, source: l.source };
  if (a === 'ignore') { if (getSeen().has(H.hash(sentence))) keep(r => H.notAMistake(r, l.group)); return log(base); }
  if (a !== 'accept') return log(base);
  const after = H.sentenceAt(text.slice(0, l.start) + replacement + text.slice(l.start + l.original.length), l.start, replacement.length), seen = getSeen();
  // Count the sentence as you wrote it, then mark the corrected one as already counted.
  keep(r => H.sentences(text).filter(s => sentence.includes(s.text)).forEach(s => H.countSentence(r, seen, s.text, lintsIn(id, s))));
  seen.add(H.hash(after)); putSeen(seen);
  recentFixes.push({ id, before: sentence, after, event: log({ ...base, replacement }) }); if (recentFixes.length > 50) recentFixes.shift();
}
// A fix counts as undone when the old sentence comes back, by Ctrl+Z or by rejecting the tracked change.
function noticeUndo(p) {
  for (const f of [...recentFixes]) { if (f.id !== p.id || !f.before || f.before === f.after) continue;
    if (p.text.includes(f.after)) f.there = true;
    else if (f.there && p.text.includes(f.before)) { recentFixes.splice(recentFixes.indexOf(f), 1); if (set.record) keep(r => { const e = r.events.find(x => x.id === f.event); if (e) e.a = 'undo'; }); } }
}
// Counts sentences once you have left them alone for half a minute, so half-typed text is not counted.
const touched = new Map(), counted = new Map(), IDLE = 30000;
function countQuiet() {
  if (!set.record || harperLoading || !doc) return;
  const stop = skipFrom ? order.indexOf(skipFrom) : -1, ids = (stop < 0 ? order : order.slice(0, stop)).filter(id => (texts.get(id) || '').trim() && counted.get(id) !== texts.get(id) && Date.now() - (touched.get(id) || 0) > IDLE);
  if (!ids.length) return;
  const seen = getSeen(), n = seen.size;
  const todo = ids.flatMap(id => { counted.set(id, texts.get(id)); return H.sentences(texts.get(id)).filter(s => /[.?!]["'”’)\]]*$/.test(s.text) && !seen.has(H.hash(s.text))).map(s => [s.text, lintsIn(id, s)]); });
  if (!todo.length) return;
  keep(r => todo.forEach(([s, g]) => H.countSentence(r, seen, s, g)));
  if (seen.size > n) putSeen(seen);
  if (!$('habits').hidden) drawHabits();
}
const say = (t, bad) => { $('status').textContent = t; $('status').className = bad ? 'bad' : ''; };
const fail = e => { console.error(e); say(e.message || String(e), true); };

/* ---------- Offline checker ---------- */
let worker, seq = 0, harperOK = false, harperLoading = true;
const waiting = new Map();
function harper(type, payload) { return new Promise((res, rej) => { const id = ++seq; waiting.set(id, [res, rej]); worker.postMessage({ id, type, payload }); }); }
async function startHarper() {
  worker = new Worker(new URL('../harper-worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = ({ data }) => { const w = waiting.get(data.id); waiting.delete(data.id); if (w) data.error ? w[1](new Error(data.error)) : w[0](data.result); };
  worker.onerror = () => { harperOK = false; for (const [, r] of waiting.values()) r(new Error('checker stopped')); waiting.clear(); };
  await harper('boot', { words: [...DICTIONARY, ...dict], english: set.english }); harperOK = true;
}
const hiddenIn = new Map();
const KIND = k => /Spelling|Typo/.test(k) ? 'Spelling' : /Style|Readability|Redundancy|WordChoice|Enhancement/.test(k) ? 'Clarity' : 'Grammar';
const keyOf = l => l.type + '|' + l.original.toLowerCase();
async function lintText(id, text) {
  let found = [...H.ownLints(rec, text), ...academicLints(text, set.english)];
  if (harperOK) try {
    const own = new Set(dict.map(w => w.toLowerCase()));
    for (const l of await harper('lint', text)) {
      const type = KIND(l.kind);
      if (!l.original.trim() || own.has(l.original.toLowerCase()) || isLabel(text, l.start, l.original)) continue;
      if (type === 'Spelling' && isScienceToken(text, l.start, l.original)) continue;
      found.push(fillEmpty(text, { start: l.start, original: l.original, suggestions: l.suggestions, type, message: l.message.replace(/`([^`]*)`/g, "“$1”"), source: "harper", group: type === 'Spelling' ? type : type + ': ' + l.kind.replace(/([a-z])([A-Z])/g, '$1 $2') }));
    }
  } catch (e) { console.error(e); }
  for (const s of H.sentences(text)) { const n = words(s.text); if (n > 40) found.push({ start: s.start, original: s.text, suggestions: [], type: 'Clarity', message: `This sentence is ${n} words long.`, source: 'rule', group: 'Clarity: Readability' }); }
  const g = (deep.get(id) || []).filter(l => text.substr(l.start, l.original.length) === l.original).map(l => ({ ...l, group: 'Gemini: ' + l.type }));
  const left = [...found, ...g].filter(l => !ignored.has(keyOf(l))), show = left.filter(l => !hide.has(l.group));
  hiddenIn.set(id, left.length - show.length);
  return dropOverlaps(show);
}
async function check(paras, force) {
  for (const p of paras) {
    if (p.text == null) { texts.delete(p.id); lints.delete(p.id); deep.delete(p.id); order = order.filter(x => x !== p.id); continue; }
    if (texts.get(p.id) !== p.text) { if (texts.has(p.id)) touched.set(p.id, Date.now()); noticeUndo(p); }
    if (!force && texts.get(p.id) === p.text) continue;
    texts.set(p.id, p.text);
    const i = order.indexOf(p.id), r = skipFrom ? order.indexOf(skipFrom) : -1;
    const l = !p.text.trim() || (r >= 0 && i >= r) ? [] : await lintText(p.id, p.text);
    if (texts.get(p.id) !== p.text) continue;      // edited while we were checking
    const had = (lints.get(p.id) || []).length;
    lints.set(p.id, l);
    if (l.length || had) { toMark.set(p.id, l); drainMarks(); }
  }
}
// Suggestions are shown in the document in the background, so a long paper does not hold up the panel.
const toMark = new Map(); let marking = null;
function drainMarks() {
  if (!set.show) return toMark.clear();
  return marking = marking || (async () => {
    while (toMark.size && set.show) {
      if (busy) { await new Promise(r => setTimeout(r, 150)); continue; }
      const [id, l] = toMark.entries().next().value; toMark.delete(id);
      if (!texts.has(id)) continue;
      const was = doc.marks;
      if (!await doc.mark(id, l, texts.get(id))) for (const i of order) if ((lints.get(i) || []).length) toMark.set(i, lints.get(i));
      if (was && !doc.marks) summary();
    }
    toMark.clear();
  })().catch(e => console.error(e)).finally(() => { marking = null; if (toMark.size) drainMarks(); });
}
async function showMarks(on) {
  set.show = on; save(); toMark.clear(); await marking; await doc.unmark();
  if (on) for (const id of order) if ((lints.get(id) || []).length) toMark.set(id, lints.get(id));
  drainMarks(); summary();
}
async function checkAll(force) {
  const all = await doc.all();
  order = all.map(p => p.id);
  const live = new Set(order); for (const id of [...texts.keys()]) if (!live.has(id)) { texts.delete(id); lints.delete(id); deep.delete(id); }
  const r = refIndex(all); skipFrom = r < 0 ? null : all[r].id;
  await check(all, force); draw(); summary();
}
function summary() {
  const n = order.reduce((s, id) => s + (lints.get(id) || []).length, 0), w = order.reduce((s, id) => s + words(texts.get(id) || ''), 0);
  say(`${n} suggestion${n === 1 ? '' : 's'} in ${w.toLocaleString('en-US')} words.` + (harperOK ? '' : harperLoading ? ' Still loading the grammar engine, so more may appear.' : ' The grammar engine did not load, so only the academic rules are running.') + (!set.show || doc.how === 'underline' ? '' : ' ' + doc.markProblem));
}
const pending = new Set(); let timer, autoTimer; const autoIds = new Set();
function changed(ids) {
  ids.forEach(i => { pending.add(i); autoIds.add(i); });
  clearTimeout(timer); timer = setTimeout(flush, 1200);
  clearTimeout(autoTimer); if (set.auto && set.key) autoTimer = setTimeout(autoDeep, 6000);
}
async function flush() {
  if (busy) { timer = setTimeout(flush, 800); return; }
  const ids = [...pending]; pending.clear();
  try { if (ids.some(i => !order.includes(i))) await checkAll(); else { await check(await doc.one(ids)); draw(); summary(); } } catch (e) { fail(e); }
}
async function autoDeep() {
  const ids = [...autoIds]; autoIds.clear();
  const ps = (await doc.one(ids)).filter(p => p.text && words(p.text) > 7).slice(0, 5);
  if (ps.length) try { await runDeep(ps); } catch (e) { fail(e); }
}

/* ---------- Suggestions ---------- */
function draw() {
  top5 = new Set(Object.keys(often).filter(k => often[k] >= 5).sort((a, b) => often[b] - often[a]).slice(0, 5));
  const all = order.flatMap(id => (lints.get(id) || []).map(l => ({ ...l, id })));
  const n = {}; all.forEach(l => n[l.type] = (n[l.type] || 0) + 1);
  if (filter && !n[filter]) filter = '';
  $('kinds').replaceChildren(...(all.length ? ['', ...KINDS.filter(k => n[k])] : []).map(k => { const b = h('button', { textContent: (k || 'All') + ' ' + (k ? n[k] : all.length), onclick: () => { filter = k; shown = 60; draw(); } }); b.setAttribute('aria-pressed', filter === k); return b; }));
  const list = all.filter(l => !filter || l.type === filter);
  if (set.first) list.sort((a, b) => isOften(b) - isOften(a));   // otherwise stays in document order
  const nh = order.reduce((s, id) => s + (lints.has(id) && hiddenIn.get(id) || 0), 0); $('hid').hidden = !nh; $('hid').firstElementChild.textContent = `${nh} hidden, because you usually ignore ${nh === 1 ? 'this type' : 'these types'}.`;
  $('list').replaceChildren(...list.slice(0, shown).map(card));
  if (list.length > shown) $('list').append(h('button', { textContent: `Show ${Math.min(60, list.length - shown)} more`, onclick: () => { shown += 60; draw(); } }));
  drawHere();
  if (!all.length && order.length) $('list').append(h('p', { textContent: 'Nothing to fix. New problems appear here as you write.' }));
}
// Put the cursor in a marked word and its suggestion comes to the top of the panel.
let here = null, moveTimer;
const moved = () => { clearTimeout(moveTimer); moveTimer = setTimeout(async () => { if (busy || ($('check').hidden && $('rewrite').hidden)) return; try { here = await doc.cursor(); drawHere(); drawWord(here); } catch (e) { console.error(e); } }, 250); };
function drawHere() {
  const l = here && (lints.get(here.id) || []).find(l => l.start <= here.at && here.at <= l.start + l.original.length);
  $('here').hidden = !l; $('here').replaceChildren(...(l ? [h('h2', { textContent: 'At your cursor' }), card({ ...l, id: here.id })] : []));
}
// One of your five most common types, seen at least five times.
let top5 = new Set(); const isOften = l => top5.has(l.group) ? often[l.group] : 0;
function card(l) {
  const kind = h('div', { className: 'kind', textContent: l.type + (l.source === 'gemini' ? ' (Gemini)' : '') }); kind.style.color = `var(--${l.type.replace(/\W/g, '')})`; if (isOften(l)) kind.append(h('span', { className: 'often', textContent: 'Frequent for you' }));
  const t = texts.get(l.id) || '', a = Math.max(0, l.start - 28), b = l.start + l.original.length;
  const where = h('button', { className: 'find', title: 'Show in the document', onclick: () => doc.show(l.id, l.original).catch(fail) }, (a ? '…' : '') + t.slice(a, l.start), h('b', { textContent: l.original }), t.slice(b, b + 22) + (b + 22 < t.length ? '…' : ''));
  return h('div', { className: 'item' }, kind, where, h('p', { textContent: l.message }), h('div', { className: 'fixes' },
    ...l.suggestions.map(s => h('button', { className: 'fix', textContent: s, onclick: () => fix(l, s) })),
    h('button', { className: 'quiet', textContent: 'Ignore', onclick: () => ignore(l) }),
    l.type === 'Spelling' ? h('button', { className: 'quiet', textContent: 'Add to dictionary', onclick: () => learn(l.original, l) }) : null));
}
async function work(fn) { if (busy) return; busy = true; try { return await fn(); } catch (e) { fail(e); } finally { busy = false; } }
const recheck = async id => { await check(await doc.one([id]), true); draw(); summary(); };
const fix = (l, s) => work(async () => { const before = texts.get(l.id); await doc.apply(l.id, [{ start: l.start, original: l.original, replacement: s }], set.track); logLint('accept', l, l.id, before, s); await recheck(l.id); });
const ignore = l => work(async () => { logLint('ignore', l, l.id, texts.get(l.id)); ignored.add(keyOf(l)); store.set('ignored', [...ignored]); await recheckAllCached(); });
const learn = (w, l) => work(async () => { if (l) logLint('dictionary', l, l.id, texts.get(l.id)); dict = [...new Set([...dict, w])]; store.set('dictionary', dict); $('dict').value = dict.join('\n'); if (harperOK) await harper('words', [w]); await recheckAllCached(); });
const recheckAllCached = () => checkAll(true);
// Accept or dismiss from Word's own pop-up on an underline.
const popup = (l, yes, s) => setTimeout(() => work(async () => {
  const id = order.find(i => (lints.get(i) || []).includes(l));
  if (!id) return;
  if (!yes) { logLint('ignore', l, id, texts.get(id)); ignored.add(keyOf(l)); store.set('ignored', [...ignored]); return recheck(id); }
  const before = texts.get(id), [now] = await doc.one([id]);
  if (now.text === before) await doc.apply(id, [{ start: l.start, original: l.original, replacement: s || l.suggestions[0] }], set.track);   // Word left the text alone
  logLint('accept', l, id, before, s || l.suggestions[0]);
  await recheck(id);
}), 400);

/* ---------- Gemini ---------- */
const opts = x => ({ key: set.key, model: set.model, doc: set.doc, english: set.english, style: set.teach ? H.styleNotes(rec) : '', ...x });
function needKey() { if (set.key && set.model) return true; tab('settings'); say('Add a Gemini key first. The offline checks work without one.', true); $('key').focus(); return false; }
const notice = () => set.plan === 'free' ? ' With a free key, Google may use what you send. Do not use it for unpublished work.' : '';
async function runDeep(ps) {
  const chunks = []; let c = [], n = 0;
  for (const p of ps) { const w = words(p.text); if (n + w > 1200 && c.length) { chunks.push(c); c = []; n = 0; } c.push(p); n += w; }
  if (c.length) chunks.push(c);
  for (let i = 0; i < chunks.length; i++) {
    say(`Gemini is checking part ${i + 1} of ${chunks.length}…`);
    const found = await gemini.deepCheck(opts(), chunks[i]);
    for (const p of chunks[i]) deep.set(p.id, found.filter(f => f.id === p.id));
    await check(await doc.one(chunks[i].map(p => p.id)), true); draw();
  }
  summary();
}
const bodyParas = async () => { const all = await doc.all(), r = refIndex(all); return (r < 0 ? all : all.slice(0, r)).filter(p => p.text.trim()); };
const running = async (btn, label, fn) => { if (busy) return; const t = btn.textContent; btn.textContent = label; btn.disabled = true; await work(fn); btn.textContent = t; btn.disabled = false; };

const wishes = () => ({ note: $('note').value.trim(), amount: $('amount').value, frozen: $('frozen').value.split(',').map(s => s.trim()).filter(Boolean).slice(0, 30) });
/* A word at the cursor. Nothing is sent until you press the button. */
let word = null;
async function drawWord(c) {
  let w = null;
  if (set.key && set.model && c && !c.many && texts.has(c.id)) {
    const t = texts.get(c.id);
    if (c.to > c.at) { const s = t.slice(c.at, c.to), x = s.trim(); if (x && words(x) <= 5) w = { text: x, start: c.at + s.indexOf(x) }; }
    else for (const m of t.matchAll(/[\p{L}][\p{L}'’\-]{2,}/gu)) if (m.index <= c.at && c.at <= m.index + m[0].length) w = { text: m[0], start: m.index };
    if (w) { const s = H.sentences(t).find(s => s.start <= w.start && s.start + s.text.length >= w.start + w.text.length); w = s ? { ...w, id: c.id, para: t, s } : null; }
  }
  if (word && w && word.id === w.id && word.start === w.start && word.text === w.text && word.para === w.para) return;
  word = w; $('word').hidden = !w; if (!w) return;
  $('word').replaceChildren(h('button', { className: 'quiet', textContent: `Other words for “${w.text}” (Gemini)`, onclick: e => findWords(w, e.target) }));
}
const findWords = (w, btn) => running(btn, 'Looking…', async () => {
  const all = H.sentences(w.para), i = all.findIndex(s => s.start === w.s.start), before = i > 0 ? all[i - 1].text : '', after = all[i + 1] ? all[i + 1].text : '';
  say(`Sending ${words(before) + words(w.s.text) + words(after)} words to Gemini.`);
  const list = await gemini.alternatives(opts(), { word: w.text, sentence: w.s.text, at: w.start - w.s.start, before, after });
  if (word !== w) return say('The cursor moved. Ask again for the new word.');
  $('word').replaceChildren(h('b', { textContent: list.length ? `Instead of “${w.text}”` : `Gemini found no good alternative to “${w.text}”.` }),
    ...list.map(x => h('div', { className: 'option' }, h('button', { className: 'fix', textContent: x.text, onclick: () => work(async () => {
      await doc.apply(w.id, [{ start: w.start, original: w.text, replacement: x.text }], set.track);
      log({ a: 'accept', type: 'Clarity', group: 'Word choice: Gemini alternative', original: w.text, replacement: x.text, sentence: w.s.text, source: 'gemini' });
      word = null; $('word').hidden = true; await recheck(w.id);
    }) }), h('span', { textContent: x.note }))));
  say(list.length ? 'Choose a word to put it in the document.' : '');
});
async function rewriteSentence() {
  if (!needKey()) return;
  await running($('go-one'), 'Rewriting…', async () => {
    const c = await doc.cursor(); if (!c) throw new Error('Click in a sentence of your document first.');
    if (c.many) throw new Error('Select inside one paragraph, or use “Rewrite whole paragraphs”.');
    const [p] = await doc.one([c.id]), hit = H.sentences(p.text || '').filter(s => s.start < Math.max(c.to, c.at + 1) && s.start + s.text.length >= c.at);
    // With the cursor between two sentences, take the one that follows.
    const ss = c.to === c.at ? hit.slice(-1) : hit;
    if (!ss.length) throw new Error('Click in a sentence of your document first.');
    const all = H.sentences(p.text), i = all.findIndex(s => s.start === ss[0].start), k = i + ss.length, join = a => a.map(s => s.text).join(' ');
    const around = { before: join(all.slice(Math.max(0, i - 2), i)), after: join(all.slice(k, k + 1)) };
    const last = ss[ss.length - 1], at = ss[0].start, text = p.text.slice(at, last.start + last.text.length), n = words(text) + words(around.before) + words(around.after);
    const goal = document.querySelector('[name=goal]:checked').value, paras = [{ id: p.id, text, at }];
    say(`Sending ${n} words to Gemini.`);
    const versions = await gemini.rewrite(opts({ goal, sentence: true, around, ...wishes() }), paras);
    showRewrite(paras, versions, 0, goal); $('result').scrollIntoView({ block: 'center' }); say('Choose a version, then put it in the document.');
  });
}
async function doRewrite() {
  if (!needKey()) return;
  await running($('go'), 'Rewriting…', async () => {
    const paras = (await doc.selected()).filter(p => p.text.trim()), n = paras.reduce((s, p) => s + words(p.text), 0);
    if (!paras.length) throw new Error('Click in a paragraph of your document first.');
    if (n > 3000) throw new Error('Select under 3,000 words at a time.');
    const goal = document.querySelector('[name=goal]:checked').value, target = Number($('target').value);
    if (goal === 'shorten' && !(target > 0 && target < n)) throw new Error(`The selection has ${n} words. Choose a smaller target.`);
    say(`Sending ${n} words to Gemini.`);
    const versions = await gemini.rewrite(opts({ goal, target, ...wishes() }), paras);
    showRewrite(paras, versions, 0, goal); $('result').scrollIntoView({ block: 'center' }); say('Read the changes before you accept them.');
  });
}
function showRewrite(paras, versions, k, goal) {
  const v = versions[k], count = a => a.reduce((s, t) => s + words(t), 0);
  const lost = wishes().frozen.filter(w => paras.some(p => p.text.includes(w)) && !v.join('\n').includes(w));
  const warn = [...paras.flatMap((p, i) => factCheck(p.text, v[i])), ...(lost.length ? ['Words you asked to keep are missing: ' + lost.join(', ')] : [])];
  const pick = versions.length > 1 ? h('div', { className: 'chips' }, ...versions.map((_, i) => { const b = h('button', { textContent: 'Version ' + (i + 1), onclick: () => showRewrite(paras, versions, i, goal) }); b.setAttribute('aria-pressed', i === k); return b; })) : null;
  const body = h('div', { className: 'text' });
  paras.forEach((p, i) => { if (i) body.append('\n\n'); diff(p.text, v[i]).forEach(d => body.append(d.type === 'same' ? d.text : h(d.type, { textContent: d.text }))); });
  $('result').replaceChildren(...[pick, h('p', { textContent: `${count(paras.map(p => p.text))} words before, ${count(v)} after.` }),
    ...warn.map(w => h('p', { className: 'warn', textContent: w })), body,
    h('div', { className: 'row' },
      h('button', { className: 'main', textContent: doc.kind === 'word' && set.track ? 'Insert as tracked changes' : 'Replace in document', onclick: () => work(async () => {
        for (const [i, p] of paras.entries()) { const e = toEdits(p.text, v[i]).map(x => ({ ...x, start: x.start + (p.at || 0) })); if (e.length) { await doc.apply(p.id, e, set.track); log({ a: 'rewrite', goal, version: k + 1, of: versions.length, original: p.text.slice(0, 6000), replacement: v[i].slice(0, 6000) }); } }
        $('result').replaceChildren(); await checkAll(); say('Inserted.' + (doc.kind === 'word' && set.track ? ' Accept or reject each change under Review in Word.' : ''));
      }) }),
      h('button', { textContent: 'Copy', onclick: () => copy(v.join('\n\n')) }))].filter(Boolean));
}
async function copy(t) {
  try { await navigator.clipboard.writeText(t); }
  catch { const a = h('textarea', { value: t }); document.body.append(a); a.select(); document.execCommand('copy'); a.remove(); }
  say('Copied.');
}

/* ---------- Whole paper ---------- */
const note = x => h('div', { className: 'item' }, h('b', { textContent: x.title }), h('p', { textContent: x.detail }), x.id ? h('button', { className: 'find', textContent: 'Show in document', onclick: () => doc.show(x.id, x.find).catch(fail) }) : null);
const report = (title, ...kids) => { $('report').replaceChildren(h('h2', { textContent: title }), ...kids); $('report').scrollIntoView({ block: 'start' }); };
$('p-tech').onclick = () => running($('p-tech'), 'Checking…', async () => {
  const all = await doc.all(), r = refIndex(all), names = (r < 0 ? all : all.slice(0, r)).flatMap(p => speciesIn(p.text).map(s => ({ ...s, id: p.id, text: p.text })));
  const plain = await doc.notItalic(names), issues = [...firstUse(all), ...abbreviations(r < 0 ? all : all.slice(0, r)), ...citations(all)];
  const box = plain.length ? h('div', { className: 'item' }, h('b', { textContent: `${plain.length} species name${plain.length > 1 ? 's are' : ' is'} not in italics` }), h('p', { textContent: [...new Set(plain.map(x => x.name))].join(', ') }), h('button', { textContent: 'Italicize all', onclick: e => work(async () => { const k = await doc.italicize(plain); e.target.closest('.item').remove(); say(`${k} name${k === 1 ? '' : 's'} set in italics.`); }) })) : null;
  report('Names, abbreviations and citations', ...[box, ...issues.map(note)].filter(Boolean), ...(box || issues.length ? [] : [h('p', { textContent: 'No problems found.' })]), h('p', { textContent: 'Gene names are not checked here, because the rules differ between organisms. Check them by eye.' }));
  say(`${issues.length + (box ? 1 : 0)} point${issues.length + (box ? 1 : 0) === 1 ? '' : 's'} to look at.`);
});
$('p-stats').onclick = () => running($('p-stats'), 'Counting…', async () => {
  const s = statistics(await doc.all()), row = (tag, a, b) => h('tr', {}, h(tag, { textContent: a }), h(tag, { className: 'n', textContent: b })), num = x => x.toLocaleString('en-US');
  if (!s.words) throw new Error('Write something first.');
  report('Writing statistics', h('table', {}, row('th', 'Section', 'Words'), ...(s.sections.length > 1 ? s.sections.map(x => row('td', x.name, num(x.words))) : []), row('td', 'Total, without references', num(s.words))),
    h('table', {}, row('th', 'Measure', 'Value'), row('td', 'Words per sentence, on average', s.perSentence.toFixed(1)), row('td', `Sentences over ${s.limit} words`, num(s.long.length)), row('td', 'Reading ease (Flesch)', s.ease.toFixed(0))),
    h('p', { textContent: 'A higher reading ease is easier to read. Scientific terms lower it, so use it to compare your own drafts. Sections come from common headings on their own line, such as Introduction or Methods.' }),
    ...(s.long.length ? [h('h2', { textContent: 'Longest sentences' })] : []), ...s.long.slice(0, 10).map(x => note({ id: x.id, find: x.text.slice(0, 120), title: x.words + ' words', detail: x.text.length > 220 ? x.text.slice(0, 220) + '…' : x.text })));
  say('');
});
$('cite-use').onclick = () => work(async () => {
  const c = await doc.cursor(); if (!c) throw new Error('Click in a sentence of your document first.');
  const [p] = await doc.one([c.id]), s = H.sentences(p.text || '').filter(s => s.start <= c.at && s.start + s.text.length >= c.at).pop();
  if (!s) throw new Error('Click in a sentence of your document first.');
  $('cite-q').value = keywords(s.text).join(' '); $('cite-q').focus(); say('Change the words if you like, then search.');
});
$('cite-form').onsubmit = e => { e.preventDefault(); running($('cite-go'), 'Searching…', async () => {
  const q = $('cite-q').value.trim(); if (!q) throw new Error('Type a few words first.');
  const r = await searchPubMed(q);
  report('Papers in PubMed', h('p', { textContent: (r.papers.length ? `Searched for: ${r.used}.` : `Nothing found for: ${r.used}. Try fewer or more general words.`) + (r.dropped.length ? ` Left out to find more: ${r.dropped.join(', ')}.` : '') }),
    ...(r.papers.length ? [h('p', { textContent: 'These match your words. They may support or contradict your sentence, so read a paper before you cite it.' })] : []),
    ...r.papers.map(x => h('div', { className: 'item' }, h('b', { textContent: x.title }), h('p', { textContent: `${x.authors}. ${x.journal}, ${x.year}.` }), h('a', { href: 'https://pubmed.ncbi.nlm.nih.gov/' + x.id + '/', target: '_blank', rel: 'noopener', textContent: 'Read in PubMed' }), ' ', h('button', { className: 'quiet', textContent: 'Copy reference', onclick: () => copy(x.reference) }))));
  say(r.papers.length ? `${r.papers.length} paper${r.papers.length > 1 ? 's' : ''} to look at.` : 'No papers found.');
}); };
$('p-similar').onclick = () => running($('p-similar'), 'Choosing sentences…', async () => {
  const s = searchSentences(await doc.all());
  report('Sentences to search for overlap', h('p', { textContent: 'These are the most distinctive sentences. Each link searches Google Scholar for the exact words. Only the phrase you click is sent to Google. This is a spot check, not a replacement for Turnitin or iThenticate.' }),
    ...s.map(x => h('div', { className: 'item' }, h('p', { textContent: x.text }), h('a', { href: 'https://scholar.google.com/scholar?q=' + encodeURIComponent('"' + x.phrase + '"'), target: '_blank', rel: 'noopener', textContent: 'Search this phrase' }))), ...(s.length ? [] : [h('p', { textContent: 'The document needs a few longer sentences first.' })]));
  say('');
});
$('p-ai').onclick = () => {
  const uses = ['correct grammar and spelling', 'improve clarity and readability', 'shorten text', 'paraphrase passages', 'give feedback on the structure of the manuscript'];
  const tool = h('input', { id: 'ai-tool', value: set.model ? `Gemini (${set.model}, Google)` : 'Gemini (Google)' }), out = h('div', { className: 'text' });
  const ticks = uses.map((u, i) => h('input', { type: 'checkbox', checked: i < 2, id: 'ai-' + i, onchange: () => make() }));
  const make = () => { const p = uses.filter((_, i) => ticks[i].checked), l = p.length < 2 ? p[0] || '…' : p.slice(0, -1).join(', ') + (p.length > 2 ? ',' : '') + ' and ' + p[p.length - 1];
    out.textContent = `During the preparation of this work, the authors used ${tool.value.trim() || '…'} to ${l}. The authors reviewed and edited the output and take full responsibility for the content of the publication.`; };
  tool.oninput = make; make();
  report('AI-use statement', h('p', { textContent: 'Tick only what you did. Rules differ, so check your journal or funder, and whether they want it in the methods or acknowledgments.' }), h('label', {}, 'Tool and version ', tool), ...ticks.map((t, i) => h('label', { className: 'tick' }, t, ' ' + uses[i][0].toUpperCase() + uses[i].slice(1))), out, h('button', { textContent: 'Copy', onclick: () => copy(out.textContent) }));
};
document.querySelectorAll('[data-review]').forEach(b => b.onclick = () => { if (!needKey()) return; const title = b.textContent; running(b, 'Reading…', async () => {
  const ps = await bodyParas(), n = ps.reduce((s, p) => s + words(p.text), 0);
  if (n > 25000) throw new Error('This document is over 25,000 words. Split it into parts first.');
  say(`Sending ${n.toLocaleString('en-US')} words to Gemini.`);
  const notes = await gemini.review(opts({ kind: b.dataset.review, guide: b.dataset.review === 'reviewer' ? $('guide').value.trim().slice(0, 20000) : '' }), ps);
  report(title, ...(notes.length ? notes.map(note) : [h('p', { textContent: 'Gemini found nothing to raise.' })])); say('These are suggestions. Check each one against your paper.');
}); });

/* ---------- Habits page ---------- */
function drawHabits() {
  rec = loadRec(); learnt(); drawTeach();
  const t = H.trends(rec), fixes = H.commonFixes(rec).slice(0, 8), now = H.hidden(rec), out = [], num = x => x.toFixed(1);
  const again = async () => { drawHabits(); await recheckAllCached(); };
  const row = (tag, ...c) => h('tr', {}, ...c.map((x, i) => h(tag, { className: i ? 'n' : '' }, x)));
  $('record').checked = set.record;
  out.push(h('h2', { textContent: 'My habits' }));
  if (!t.list.length) out.push(h('p', { textContent: t.words ? `No mistakes counted in ${t.words.toLocaleString('en-US')} words.` : 'Nothing counted yet. Sentences are counted once you have left them alone for about half a minute.' }));
  else {
    out.push(h('p', { textContent: `Most common in the ${t.words.toLocaleString('en-US')} words checked so far.` + (t.enough ? ' The last columns are per 1,000 words.' : ' Whether they are decreasing shows here after 300 words in each of two different weeks.') }));
    out.push(h('table', {}, t.enough ? row('th', 'Type', 'Before', 'This week') : row('th', 'Type', 'Found'), ...t.list.slice(0, 10).map(x => t.enough ? row('td', x.group, num(x.before), num(x.thisWeek) + { down: ' ↓ fewer', up: ' ↑ more', same: ' same' }[x.change]) : row('td', x.group, String(x.total)))));
  }
  if (fixes.length) out.push(h('h2', { textContent: 'Fixes you make often' }), h('table', {}, row('th', 'Change', 'Times'), ...fixes.map(f => row('td', `${f.original} → ${f.replacement}`, String(f.n)))));
  out.push(h('h2', { textContent: 'Hidden for you' }), h('p', { textContent: !set.adapt ? 'Hiding is switched off in Settings.' : now.size ? 'You turned these down at least five times and rarely accepted them.' : 'Nothing is hidden. A type is hidden after you turn down five different suggestions of it. Spelling is never hidden.' }));
  if (set.adapt) for (const g of now) out.push(h('div', { className: 'item' }, h('p', { textContent: g }), h('button', { textContent: 'Show these again', onclick: () => work(async () => { keep(r => { r.over[g] = { since: new Date().toISOString() }; }); await again(); }) })));
  if (rec.own.length) out.push(h('h2', { textContent: 'My own checks' }), ...rec.own.map(o => h('div', { className: 'item' }, h('p', { textContent: `${o.wrong} → ${o.right || '(delete)'}` }), h('button', { textContent: 'Stop flagging this', onclick: () => work(async () => { keep(r => { r.own = r.own.filter(x => x.wrong !== o.wrong); }); await again(); }) }))));
  const ev = rec.events.slice(-30).reverse();
  out.push(h('details', {}, h('summary', { textContent: `Saved records (${rec.events.length})` }), ...(rec.events.length > 30 ? [h('p', { textContent: 'The newest 30 are shown. Export to read them all.' })] : []), ...ev.map(e => h('div', { className: 'item' }, h('b', { textContent: H.actionName(e.a) }), h('p', { textContent: e.a === 'rewrite' ? e.replacement : (e.original || '') + (e.replacement != null ? ' → ' + (e.replacement || '(deleted)') : '') }), e.sentence ? h('p', { textContent: e.sentence }) : null, h('button', { className: 'quiet', textContent: 'Delete this record', onclick: ev => { keep(r => { r.events = r.events.filter(x => x.id !== e.id); }); ev.target.closest('.item').remove(); } })))));
  const open = $('habits-body').querySelector('details'); if (open && open.open) out[out.length - 1].open = true;
  $('habits-body').replaceChildren(...out);
}
const box = name => { for (const b of ['exp', 'imp', 'wipe']) $(b + '-box').hidden = b !== name || !$(b + '-box').hidden; };
['exp', 'imp', 'wipe'].forEach(b => $(b).onclick = () => box(b));
const today = () => { const d = new Date(), p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };
const feedback = () => { rec = loadRec(); return H.toFile(rec, { dictionary: dict, ignored: [...ignored], seen: [...getSeen()] }); };
$('exp-file').onclick = () => { const a = h('a', { href: URL.createObjectURL(new Blob(['\ufeff' + feedback()], { type: 'text/plain' })), download: `marginalia-feedback-${today()}.txt` }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); say(`Look in Downloads for ${a.download}. If it is not there, use Copy as text.`); };
$('exp-copy').onclick = () => copy(feedback());
const bringIn = text => work(async () => {
  const f = H.fromFile(text.replace(/^\ufeff/, '')), n = keep(r => H.merge(r, f.rec));
  dict = [...new Set([...dict, ...f.dictionary])]; store.set('dictionary', dict); $('dict').value = dict.join('\n'); if (harperOK && f.dictionary.length) await harper('words', f.dictionary);
  ignored = new Set([...ignored, ...f.ignored]); store.set('ignored', [...ignored]); putSeen(new Set([...f.seen, ...getSeen()]));
  $('imp-text').value = ''; $('imp-file').value = ''; $('imp-box').hidden = true; drawHabits(); await recheckAllCached(); say(`Imported ${n} new record${n === 1 ? '' : 's'}.`);
});
$('imp-file').onchange = async e => { const f = e.target.files[0]; if (f) bringIn(await f.text()); };
$('imp-go').onclick = () => bringIn($('imp-text').value);
$('wipe-no').onclick = () => box('');
$('wipe-yes').onclick = () => work(async () => { rec = H.empty(); store.set('habits', rec); store.set('habits.seen', ''); learnt(); recentFixes.length = 0; order.forEach(id => counted.set(id, texts.get(id))); box(''); drawHabits(); await recheckAllCached(); say('Your profile was deleted from this computer.'); });
function recording(on) { set.record = on; save(); store.set('news', 1); $('news').hidden = true; $('record').checked = on; say(on ? 'Recording is on. It stays in your profile on this computer.' : 'Recording is off. What was saved before is still here until you delete it.'); }
$('record').onchange = e => recording(e.target.checked);
$('news-ok').onclick = () => recording(true); $('news-off').onclick = () => recording(false);
$('hid-see').onclick = () => tab('habits');
addEventListener('storage', e => { if (e.key === 'marginalia.habits') { rec = loadRec(); learnt(); } });

$('miss').onclick = async () => {
  const f = $('miss-form'); f.hidden = false; f.reset();
  try { const s = await doc.selection(), t = s.text.trim(), i = s.around.indexOf(t); if (t && t.length <= 200) { $('miss-wrong').value = t; $('miss-sentence').value = i < 0 ? '' : H.sentenceAt(s.around, i, t.length); } else if (t) $('miss-sentence').value = t.slice(0, 2000); } catch (e) { console.error(e); }
  ($('miss-wrong').value ? $('miss-right') : $('miss-wrong')).focus();
};
$('miss-cancel').onclick = () => { $('miss-form').hidden = true; };
$('miss-form').onsubmit = e => { e.preventDefault(); work(async () => {
  const wrong = $('miss-wrong').value.trim(), right = $('miss-right').value.trim(), watch = $('miss-watch').checked;
  if (!wrong) throw new Error('Type the wrong words first.');
  if (watch && !right) throw new Error('To flag these words from now on, fill in “Should be” too.');
  // Saved even when automatic recording is off, because you pressed Save.
  keep(r => { H.add(r, { a: 'missed', doc: set.doc, original: wrong, replacement: right, sentence: $('miss-sentence').value.trim() }); if (watch) r.own = [...r.own.filter(x => x.wrong.toLowerCase() !== wrong.toLowerCase()), { wrong, right }]; });
  $('miss-form').hidden = true; if (watch) await recheckAllCached(); say(watch ? 'Saved. Marginalia will flag these words from now on.' : 'Saved in your profile.');
}); };

/* ---------- Settings and start ---------- */
const TABS = { check: 'check', rewrite: 'rewrite', paper: 'whole', habits: 'habits', settings: 'settings' };
function tab(k) { if (k === 'habits') drawHabits();  for (const t in TABS) { $('t-' + t).setAttribute('aria-selected', t === k); $('t-' + t).tabIndex = t === k ? 0 : -1; $(TABS[t]).hidden = t !== k; } }
Object.keys(TABS).forEach((k, i, a) => { $('t-' + k).onclick = () => tab(k); $('t-' + k).onkeydown = e => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { const n = a[(i + d + a.length) % a.length]; tab(n); $('t-' + n).focus(); } }; });
const drawTeach = () => { $('teach-text').textContent = H.styleNotes(rec) || 'Nothing yet. This fills in as you accept fixes and rewrites.'; };
function drawSettings() {
  $('doc').value = set.doc; $('english').value = set.english; $('track').checked = set.track; $('show').checked = set.show; $('key').value = set.key; $('plan').value = set.plan; $('auto').checked = set.auto; $('dict').value = dict.join('\n');
  $('plan-note').textContent = set.plan === 'free' ? 'Google may use text sent with a free key to improve its products. Keep unpublished papers, grants and other people’s manuscripts out of it.' : 'Google says it does not use text sent with a paid key to improve its products. Usage is billed to your Google account.';
  $('model-row').hidden = !set.models.length; $('model').replaceChildren(...set.models.map(m => h('option', { value: m.id, textContent: m.name, selected: m.id === set.model })));
  $('adapt').checked = set.adapt; $('first').checked = set.first; $('teach').checked = set.teach;
  $('shared').textContent = set.teach ? 'Shared now with: Gemini.' : 'Shared now with: nobody.';
  $('teach-note').textContent = 'Off unless you tick it. When on, each rewrite and Gemini check also sends Google your preferred wording and up to three short passages you accepted before, which may come from other documents.' + notice();
  drawTeach();
  $('deep-note').textContent = set.key ? 'Sends your text to Google.' + notice() : 'Needs a Gemini key. Offline checks send nothing.';
}
$('doc').onchange = e => { set.doc = e.target.value; save(); };
$('english').onchange = e => work(async () => { set.english = e.target.value; save(); deep.clear(); say('Changing to ' + set.english + ' English…'); harperOK = false; worker.terminate(); for (const [, r] of waiting.values()) r(new Error('checker restarted')); waiting.clear(); await startHarper(); await recheckAllCached(); });
$('track').onchange = e => { set.track = e.target.checked; save(); };
$('show').onchange = e => showMarks(e.target.checked).catch(fail);
$('plan').onchange = e => { set.plan = e.target.value; save(); drawSettings(); };
$('model').onchange = e => { set.model = e.target.value; save(); };
$('auto').onchange = e => { set.auto = e.target.checked; save(); say(set.auto ? 'Finished paragraphs will be sent to Google.' + notice() : 'Automatic Gemini checks are off.'); };
$('adapt').onchange = e => { set.adapt = e.target.checked; save(); learnt(); work(recheckAllCached); };
$('first').onchange = e => { set.first = e.target.checked; save(); draw(); };
$('teach').onchange = e => { set.teach = e.target.checked; save(); drawSettings(); say(set.teach ? 'Parts of your profile will be sent to Google with each Gemini request.' + notice() : 'Your profile is not shared with any AI.'); };
$('save-key').onclick = () => running($('save-key'), 'Testing…', async () => {
  const key = $('key').value.trim(); if (!key) throw new Error('Paste your key first.');
  const m = await gemini.listModels(key); if (!m.best) throw new Error('The key works, but no Gemini text model is available to it.');
  Object.assign(set, { key, models: m.list, model: m.list.some(x => x.id === set.model) ? set.model : m.best }); save(); drawSettings(); say('The key works. Gemini tools are on.');
});
$('drop-key').onclick = () => { Object.assign(set, { key: '', models: [], model: '', auto: false }); save(); drawSettings(); say('Key removed from this computer.'); };
$('save-dict').onclick = () => work(async () => { dict = [...new Set($('dict').value.split('\n').map(s => s.trim()).filter(Boolean))]; store.set('dictionary', dict); if (harperOK) await harper('words', dict); await recheckAllCached(); });
$('unignore').onclick = () => work(async () => { ignored = new Set(); store.set('ignored', []); await recheckAllCached(); });
$('goals').onchange = e => { $('target-row').hidden = e.target.value !== 'shorten'; };
$('go').onclick = doRewrite; $('go-one').onclick = rewriteSentence;
$('recheck').onclick = () => running($('recheck'), 'Checking…', () => checkAll(true));
$('deep').onclick = () => { if (needKey()) running($('deep'), 'Checking…', async () => runDeep(await bodyParas())); };

const SAMPLE = ['Plant growth-promoting bacteria improve wheat yield under salt stress',
  'Plant growth-promoting bacteria (PGPB) plays a crucial role in sustainable agriculture. In order to test there effect on wheat, we isolated 45 strains from saline soils. Due to the fact that salinity reduces root growth, inoculants must tolerate high salt (Rahman et al., 2021).',
  'E.coli and Bacillus Subtilis were grown at 37 C for 24hrs in 5ml of broth. The the cultures was then centrifuged at 5000 rpm. Indole-3-acetic acid (IAA) was measured in the supernatant, and Azospirillum brasilense was used as a positive control.',
  'Inoculated plants had 23% more root biomass than the controls (p = 0.01). This proves that the strains don’t need nitrogen fertilizer. IAA production was recieved as the main mechanism (Haque and Smith, 2019).',
  'References', 'Rahman M, Akter S, Hossain T. 2021. Salt-tolerant rhizobacteria in coastal soils. Sample Journal of Soil Biology 12:100–110.', 'Begum N, Das P. 2018. Root colonization by Bacillus species. Sample Journal of Microbiology 4:20–31.'];

async function start(inWord) {
  window.margStarted = true;
  drawSettings(); tab('check'); $('news').hidden = !set.record || !!store.get('news', 0);
  if (inWord) doc = wordAdapter(); else { document.body.classList.add('try'); $('page').hidden = false; doc = pageAdapter($('paper'), SAMPLE); }
  if (!doc.ready) return say('This version of Word is too old for Marginalia. Update Word from your Microsoft 365 account.', true);
  // The grammar engine is a 20 MB download the first time, so show the quick checks before it arrives.
  say('Checking your document…');
  const engine = startHarper().catch(e => console.error(e)).then(() => { harperLoading = false; });
  await work(async () => { try { await doc.unmark(); } catch (e) { console.error(e); } await checkAll(); await doc.watch({ changed, popup, moved }); });
  await engine;
  while (busy) await new Promise(r => setTimeout(r, 300));
  await work(() => checkAll(true));
  setInterval(countQuiet, 10000);
}
if (new URLSearchParams(location.search).has('try')) start(false);
else if (window.margReady) window.margReady.then(i => start(!!(i && i.host === 'Word')));
else { window.margStarted = true; drawSettings(); tab('check'); say('Microsoft’s Office script did not load, so Marginalia cannot talk to Word. Your network may be blocking appsforoffice.microsoft.com.', true); }
window.marginalia = { get lints() { return order.flatMap(i => lints.get(i) || []); }, get doc() { return doc; }, checkAll, get record() { return rec; } };
