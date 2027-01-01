import { academicLints, dropOverlaps, fillEmpty, isScienceToken, speciesIn, DICTIONARY } from './rules.js';
import { diff, toEdits, factCheck, words } from './diff.js';
import { refIndex, abbreviations, citations, firstUse, searchSentences } from './paper.js';
import * as gemini from './gemini.js';
import { wordAdapter } from './word.js';
import { pageAdapter } from './page.js';

const $ = id => document.getElementById(id);
const h = (tag, props, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids.filter(k => k != null)); return e; };
const KINDS = ['Spelling', 'Grammar', 'Clarity', 'Tone', 'Science', 'Stock phrase'];
const store = { get(k, d) { try { const v = localStorage.getItem('marginalia.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } }, set(k, v) { try { localStorage.setItem('marginalia.' + k, JSON.stringify(v)); } catch {} } };
const set = Object.assign({ doc: 'article', track: true, key: '', plan: 'free', model: '', models: [], auto: false }, store.get('settings', {}));
const save = () => store.set('settings', set);
let dict = store.get('dictionary', []), ignored = new Set(store.get('ignored', []));
let doc, order = [], filter = '', shown = 60, skipFrom = null, busy = false;
const texts = new Map(), lints = new Map(), deep = new Map();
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
  await harper('boot', [...DICTIONARY, ...dict]); harperOK = true;
}
const KIND = k => /Spelling|Typo/.test(k) ? 'Spelling' : /Style|Readability|Redundancy|WordChoice|Enhancement/.test(k) ? 'Clarity' : 'Grammar';
const keyOf = l => l.type + '|' + l.original.toLowerCase();
async function lintText(id, text) {
  let found = academicLints(text);
  if (harperOK) try {
    const own = new Set(dict.map(w => w.toLowerCase()));
    for (const l of await harper('lint', text)) {
      const type = KIND(l.kind);
      if (!l.original.trim() || own.has(l.original.toLowerCase())) continue;
      if (type === 'Spelling' && isScienceToken(text, l.start, l.original)) continue;
      found.push(fillEmpty(text, { start: l.start, original: l.original, suggestions: l.suggestions, type, message: l.message.replace(/`([^`]*)`/g, "“$1”"), source: "harper" }));
    }
  } catch (e) { console.error(e); }
  const g = (deep.get(id) || []).filter(l => text.substr(l.start, l.original.length) === l.original);
  return dropOverlaps([...found, ...g]).filter(l => !ignored.has(keyOf(l)));
}
async function check(paras, force) {
  for (const p of paras) {
    if (p.text == null) { texts.delete(p.id); lints.delete(p.id); deep.delete(p.id); order = order.filter(x => x !== p.id); continue; }
    if (!force && texts.get(p.id) === p.text) continue;
    texts.set(p.id, p.text);
    const i = order.indexOf(p.id), r = skipFrom ? order.indexOf(skipFrom) : -1;
    const l = !p.text.trim() || (r >= 0 && i >= r) ? [] : await lintText(p.id, p.text);
    if (texts.get(p.id) !== p.text) continue;      // edited while we were checking
    const had = (lints.get(p.id) || []).length;
    lints.set(p.id, l);
    if (l.length || had) await doc.mark(p.id, l);
  }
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
  say(`${n} suggestion${n === 1 ? '' : 's'} in ${w.toLocaleString('en-US')} words.` + (harperOK ? '' : harperLoading ? ' Still loading the grammar engine, so more may appear.' : ' The grammar engine did not load, so only the academic rules are running.') + (doc.marks ? '' : ' ' + doc.markProblem));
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
  const all = order.flatMap(id => (lints.get(id) || []).map(l => ({ ...l, id })));
  const n = {}; all.forEach(l => n[l.type] = (n[l.type] || 0) + 1);
  if (filter && !n[filter]) filter = '';
  $('kinds').replaceChildren(...(all.length ? ['', ...KINDS.filter(k => n[k])] : []).map(k => { const b = h('button', { textContent: (k || 'All') + ' ' + (k ? n[k] : all.length), onclick: () => { filter = k; shown = 60; draw(); } }); b.setAttribute('aria-pressed', filter === k); return b; }));
  const list = all.filter(l => !filter || l.type === filter);
  $('list').replaceChildren(...list.slice(0, shown).map(card));
  if (list.length > shown) $('list').append(h('button', { textContent: `Show ${Math.min(60, list.length - shown)} more`, onclick: () => { shown += 60; draw(); } }));
  if (!all.length && order.length) $('list').append(h('p', { textContent: 'Nothing to fix. New problems appear here as you write.' }));
}
function card(l) {
  const kind = h('div', { className: 'kind', textContent: l.type + (l.source === 'gemini' ? ' (Gemini)' : '') }); kind.style.color = `var(--${l.type.replace(/\W/g, '')})`;
  const t = texts.get(l.id) || '', a = Math.max(0, l.start - 28), b = l.start + l.original.length;
  const where = h('button', { className: 'find', title: 'Show in the document', onclick: () => doc.show(l.id, l.original).catch(fail) }, (a ? '…' : '') + t.slice(a, l.start), h('b', { textContent: l.original }), t.slice(b, b + 22) + (b + 22 < t.length ? '…' : ''));
  return h('div', { className: 'item' }, kind, where, h('p', { textContent: l.message }), h('div', { className: 'fixes' },
    ...l.suggestions.map(s => h('button', { className: 'fix', textContent: s, onclick: () => fix(l, s) })),
    h('button', { className: 'quiet', textContent: 'Ignore', onclick: () => ignore(l) }),
    l.type === 'Spelling' ? h('button', { className: 'quiet', textContent: 'Add to dictionary', onclick: () => learn(l.original) }) : null));
}
async function work(fn) { if (busy) return; busy = true; try { return await fn(); } catch (e) { fail(e); } finally { busy = false; } }
const recheck = async id => { await check(await doc.one([id]), true); draw(); summary(); };
const fix = (l, s) => work(async () => { await doc.apply(l.id, [{ start: l.start, original: l.original, replacement: s }], set.track); await recheck(l.id); });
const ignore = l => work(async () => { ignored.add(keyOf(l)); store.set('ignored', [...ignored]); await recheckAllCached(); });
const learn = w => work(async () => { dict = [...new Set([...dict, w])]; store.set('dictionary', dict); $('dict').value = dict.join('\n'); if (harperOK) await harper('words', [w]); await recheckAllCached(); });
const recheckAllCached = () => checkAll(true);
// Accept or dismiss from Word's own pop-up on an underline.
const popup = (l, yes, s) => setTimeout(() => work(async () => {
  const id = order.find(i => (lints.get(i) || []).includes(l));
  if (!id) return;
  if (!yes) { ignored.add(keyOf(l)); store.set('ignored', [...ignored]); return recheck(id); }
  const before = texts.get(id), [now] = await doc.one([id]);
  if (now.text === before) await doc.apply(id, [{ start: l.start, original: l.original, replacement: s || l.suggestions[0] }], set.track);   // Word left the text alone
  await recheck(id);
}), 400);

/* ---------- Gemini ---------- */
const opts = x => ({ key: set.key, model: set.model, doc: set.doc, ...x });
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

async function doRewrite() {
  if (!needKey()) return;
  await running($('go'), 'Rewriting…', async () => {
    const paras = (await doc.selected()).filter(p => p.text.trim()), n = paras.reduce((s, p) => s + words(p.text), 0);
    if (!paras.length) throw new Error('Click in a paragraph of your document first.');
    if (n > 3000) throw new Error('Select under 3,000 words at a time.');
    const goal = document.querySelector('[name=goal]:checked').value, target = Number($('target').value);
    if (goal === 'shorten' && !(target > 0 && target < n)) throw new Error(`The selection has ${n} words. Choose a smaller target.`);
    say(`Sending ${n} words to Gemini.`);
    const versions = await gemini.rewrite(opts({ goal, target, note: $('note').value.trim() }), paras);
    showRewrite(paras, versions, 0); say('Read the changes before you accept them.');
  });
}
function showRewrite(paras, versions, k) {
  const v = versions[k], count = a => a.reduce((s, t) => s + words(t), 0);
  const warn = paras.flatMap((p, i) => factCheck(p.text, v[i]));
  const pick = versions.length > 1 ? h('div', { className: 'chips' }, ...versions.map((_, i) => { const b = h('button', { textContent: 'Version ' + (i + 1), onclick: () => showRewrite(paras, versions, i) }); b.setAttribute('aria-pressed', i === k); return b; })) : null;
  const body = h('div', { className: 'text' });
  paras.forEach((p, i) => { if (i) body.append('\n\n'); diff(p.text, v[i]).forEach(d => body.append(d.type === 'same' ? d.text : h(d.type, { textContent: d.text }))); });
  $('result').replaceChildren(...[pick, h('p', { textContent: `${count(paras.map(p => p.text))} words before, ${count(v)} after.` }),
    ...warn.map(w => h('p', { className: 'warn', textContent: w })), body,
    h('div', { className: 'row' },
      h('button', { className: 'main', textContent: doc.kind === 'word' && set.track ? 'Insert as tracked changes' : 'Replace in document', onclick: () => work(async () => {
        for (const [i, p] of paras.entries()) { const e = toEdits(p.text, v[i]); if (e.length) await doc.apply(p.id, e, set.track); }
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
  const notes = await gemini.review(opts({ kind: b.dataset.review }), ps);
  report(title, ...(notes.length ? notes.map(note) : [h('p', { textContent: 'Gemini found nothing to raise.' })])); say('These are suggestions. Check each one against your paper.');
}); });

/* ---------- Settings and start ---------- */
const TABS = { check: 'check', rewrite: 'rewrite', paper: 'whole', settings: 'settings' };
function tab(k) { for (const t in TABS) { $('t-' + t).setAttribute('aria-selected', t === k); $('t-' + t).tabIndex = t === k ? 0 : -1; $(TABS[t]).hidden = t !== k; } }
Object.keys(TABS).forEach((k, i, a) => { $('t-' + k).onclick = () => tab(k); $('t-' + k).onkeydown = e => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { const n = a[(i + d + a.length) % a.length]; tab(n); $('t-' + n).focus(); } }; });
function drawSettings() {
  $('doc').value = set.doc; $('track').checked = set.track; $('key').value = set.key; $('plan').value = set.plan; $('auto').checked = set.auto; $('dict').value = dict.join('\n');
  $('plan-note').textContent = set.plan === 'free' ? 'Google may use text sent with a free key to improve its products. Keep unpublished papers, grants and other people’s manuscripts out of it.' : 'Google says it does not use text sent with a paid key to improve its products. Usage is billed to your Google account.';
  $('model-row').hidden = !set.models.length; $('model').replaceChildren(...set.models.map(m => h('option', { value: m.id, textContent: m.name, selected: m.id === set.model })));
  $('deep-note').textContent = set.key ? 'Sends your text to Google.' + notice() : 'Needs a Gemini key. Offline checks send nothing.';
}
$('doc').onchange = e => { set.doc = e.target.value; save(); };
$('track').onchange = e => { set.track = e.target.checked; save(); };
$('plan').onchange = e => { set.plan = e.target.value; save(); drawSettings(); };
$('model').onchange = e => { set.model = e.target.value; save(); };
$('auto').onchange = e => { set.auto = e.target.checked; save(); say(set.auto ? 'Finished paragraphs will be sent to Google.' + notice() : 'Automatic Gemini checks are off.'); };
$('save-key').onclick = () => running($('save-key'), 'Testing…', async () => {
  const key = $('key').value.trim(); if (!key) throw new Error('Paste your key first.');
  const m = await gemini.listModels(key); if (!m.best) throw new Error('The key works, but no Gemini text model is available to it.');
  Object.assign(set, { key, models: m.list, model: m.list.some(x => x.id === set.model) ? set.model : m.best }); save(); drawSettings(); say('The key works. Gemini tools are on.');
});
$('drop-key').onclick = () => { Object.assign(set, { key: '', models: [], model: '', auto: false }); save(); drawSettings(); say('Key removed from this computer.'); };
$('save-dict').onclick = () => work(async () => { dict = [...new Set($('dict').value.split('\n').map(s => s.trim()).filter(Boolean))]; store.set('dictionary', dict); if (harperOK) await harper('words', dict); await recheckAllCached(); });
$('unignore').onclick = () => work(async () => { ignored = new Set(); store.set('ignored', []); await recheckAllCached(); });
$('goals').onchange = e => { $('target-row').hidden = e.target.value !== 'shorten'; };
$('go').onclick = doRewrite;
$('recheck').onclick = () => running($('recheck'), 'Checking…', () => checkAll(true));
$('deep').onclick = () => { if (needKey()) running($('deep'), 'Checking…', async () => runDeep(await bodyParas())); };

const SAMPLE = ['Plant growth-promoting bacteria improve wheat yield under salt stress',
  'Plant growth-promoting bacteria (PGPB) plays a crucial role in sustainable agriculture. In order to test there effect on wheat, we isolated 45 strains from saline soils. Due to the fact that salinity reduces root growth, inoculants must tolerate high salt (Rahman et al., 2021).',
  'E.coli and Bacillus Subtilis were grown at 37 C for 24hrs in 5ml of broth. The the cultures was then centrifuged at 5000 rpm. Indole-3-acetic acid (IAA) was measured in the supernatant, and Azospirillum brasilense was used as a positive control.',
  'Inoculated plants had 23% more root biomass than the controls (p = 0.01). This proves that the strains don’t need nitrogen fertilizer. IAA production was recieved as the main mechanism (Haque and Smith, 2019).',
  'References', 'Rahman M, Akter S, Hossain T. 2021. Salt-tolerant rhizobacteria in coastal soils. Sample Journal of Soil Biology 12:100–110.', 'Begum N, Das P. 2018. Root colonization by Bacillus species. Sample Journal of Microbiology 4:20–31.'];

async function start(inWord) {
  window.margStarted = true;
  drawSettings(); tab('check');
  if (inWord) doc = wordAdapter(); else { document.body.classList.add('try'); $('page').hidden = false; doc = pageAdapter($('paper'), SAMPLE); }
  if (!doc.ready) return say('This version of Word is too old for Marginalia. Update Word from your Microsoft 365 account.', true);
  // The grammar engine is a 20 MB download the first time, so show the quick checks before it arrives.
  say('Checking your document…');
  const engine = startHarper().catch(e => console.error(e)).then(() => { harperLoading = false; });
  await work(async () => { await checkAll(); await doc.watch({ changed, popup }); });
  await engine;
  while (busy) await new Promise(r => setTimeout(r, 300));
  await work(() => checkAll(true));
}
if (new URLSearchParams(location.search).has('try')) start(false);
else if (window.margReady) window.margReady.then(i => start(!!(i && i.host === 'Word')));
else { window.margStarted = true; drawSettings(); tab('check'); say('Microsoft’s Office script did not load, so Marginalia cannot talk to Word. Your network may be blocking appsforoffice.microsoft.com.', true); }
window.marginalia = { get lints() { return order.flatMap(i => lints.get(i) || []); }, get doc() { return doc; }, checkAll };
