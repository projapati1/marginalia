// Whole-paper checks. Offline.
import { speciesIn } from './rules.js';
const COMMON = new Set('DNA RNA PCR USA UK EU UV pH ATP NCBI WHO FAO ISO SD SE CI ANOVA DOI URL PDF ID II III IV VI VII VIII IX XI XII AND OR NOT THE FIG TABLE ORCID BLAST MEGA SPSS'.split(' '));
export const refIndex = paras => { for (let i = paras.length - 1; i >= 0; i--) if (/^\s*(?:\d+\.?\s*)?(references|bibliography|literature cited|works cited)\s*:?\s*$/i.test(paras[i].text)) return i; return -1; };

export function abbreviations(paras) {
  const issues = [], def = {}, use = {};
  paras.forEach((p, i) => {
    for (const m of p.text.matchAll(/\(([A-Z][A-Za-z]*[A-Z]s?)\)/g)) {
      const k = m[1].replace(/s$/, '');
      if (COMMON.has(k) || !/[a-z]{2,}[^()]*$/.test(p.text.slice(0, m.index))) continue;
      (def[k] = def[k] || []).push({ i, at: m.index, id: p.id });
    }
    for (const m of p.text.matchAll(/\b[A-Z]{2,6}s?\b/g)) { const k = m[0].replace(/s$/, ''); if (!COMMON.has(k)) (use[k] = use[k] || []).push({ i, at: m.index, id: p.id, text: m[0] }); }
  });
  for (const k in use) {
    const d = def[k], first = use[k][0];
    if (!d) { if (use[k].length > 1) issues.push({ id: first.id, find: first.text, title: `${k} is never defined`, detail: `Used ${use[k].length} times. Spell it out at first use, unless your journal treats it as standard or it is a strain, gene or product name.` }); }
    else {
      if (first.i < d[0].i || (first.i === d[0].i && first.at < d[0].at)) issues.push({ id: first.id, find: first.text, title: `${k} is used before it is defined`, detail: 'Move the definition to the first use.' });
      if (d.length > 2) issues.push({ id: d[2].id, find: k, title: `${k} is defined ${d.length} times`, detail: 'Once in the abstract and once in the main text is enough.' });
      if (use[k].length === d.length) issues.push({ id: d[0].id, find: k, title: `${k} is defined but not used again`, detail: 'Consider removing the abbreviation.' });
    }
  }
  return issues;
}

export function citations(paras) {
  const r = refIndex(paras), issues = [];
  if (r < 0) return [{ title: 'No reference list found', detail: 'Add a heading called “References” on its own line, then run this again.' }];
  const body = paras.slice(0, r), refs = [];
  for (const p of paras.slice(r + 1)) { if (/^\s*(appendix|supplementary|figure legends?|tables?|acknowledg)/i.test(p.text)) break; if (p.text.trim().length > 20) refs.push(p); }
  if (!refs.length) return [{ title: 'The reference list is empty', detail: 'Nothing was found under the References heading.' }];
  const cited = new Map();
  for (const p of body) for (const m of p.text.matchAll(/\[(\d+(?:\s*[-–,]\s*\d+)*)\]/g))
    for (const part of m[1].split(',')) { const [a, b] = part.split(/[-–]/).map(Number); for (let n = a; n <= (b || a) && n < a + 200; n++) if (!cited.has(n)) cited.set(n, { id: p.id, find: m[0] }); }
  if (cited.size) {
    const nums = new Map(refs.map((p, i) => [Number((p.text.match(/^\s*\[?(\d{1,3})[\].)\s]/) || [])[1]) || i + 1, p]));
    for (const [n, c] of [...cited].sort((a, b) => a[0] - b[0])) if (!nums.has(n)) issues.push({ ...c, title: `Citation [${n}] has no reference`, detail: `The list has ${refs.length} entries.` });
    for (const [n, p] of nums) if (!cited.has(n)) issues.push({ id: p.id, find: p.text.slice(0, 40), title: `Reference ${n} is not cited`, detail: p.text.slice(0, 90) + '…' });
    return issues;
  }
  const norm = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const seen = new Map(), name = "([A-Z\\u00C0-\\u00DE][\\p{L}'’\\-]+)", tail = "(?:\\s+et\\s+al\\.?|\\s+(?:and|&)\\s+[A-Z\\u00C0-\\u00DE][\\p{L}'’\\-]+)?";
  const add = (n, y, p, f) => { const k = norm(n) + ' ' + y; if (!seen.has(k)) seen.set(k, { n, y, id: p.id, find: f }); };
  for (const p of body) {
    for (const m of p.text.matchAll(/\(([^()]*\b(?:19|20)\d\d[a-z]?[^()]*)\)/g))
      for (const part of m[1].split(';')) { const c = part.match(new RegExp(name + tail + ',?\\s+((?:19|20)\\d\\d[a-z]?)', 'u')); if (c) add(c[1], c[2], p, part.trim()); }
    for (const m of p.text.matchAll(new RegExp(name + tail + '\\s+\\(((?:19|20)\\d\\d[a-z]?)\\)', 'gu'))) add(m[1], m[2], p, m[0]);
  }
  if (!seen.size) return [{ title: 'No citations recognized', detail: 'This check reads numbered citations like [3] and author–year citations like (Rahman et al., 2021). Superscript numbers are not supported.' }];
  const used = new Set();
  for (const c of seen.values()) {
    const start = refs.findIndex(p => norm(p.text).replace(/^\s*[\[(]?\d*[\]).]?\s*/, '').startsWith(norm(c.n)) && p.text.includes(c.y.slice(0, 4)));
    if (start < 0) issues.push({ id: c.id, find: c.find, title: `${c.n} ${c.y} is not in the reference list`, detail: 'Check the spelling and the year, or add the reference.' });
    refs.forEach((p, i) => { if (norm(p.text).replace(/^\s*[\[(]?\d*[\]).]?\s*/, '').startsWith(norm(c.n)) && p.text.includes(c.y.slice(0, 4))) used.add(i); });
  }
  refs.forEach((p, i) => { if (!used.has(i)) issues.push({ id: p.id, find: p.text.slice(0, 40), title: 'Reference not cited in the text', detail: p.text.slice(0, 90) + '…' }); });
  return issues;
}

export function firstUse(paras) {
  const full = {}, issues = [], seen = new Set();
  const r = refIndex(paras), body = r < 0 ? paras : paras.slice(0, r);
  for (const p of body) for (const s of speciesIn(p.text)) {
    if (!s.epithet) continue;
    const k = s.genus[0] + ' ' + s.epithet;
    if (s.genus.length > 2) full[k] = true;
    else if (!full[k] && !seen.has(k)) { seen.add(k); issues.push({ id: p.id, find: s.name, title: `${s.name} is abbreviated at first use`, detail: 'Write the genus in full the first time.' }); }
  }
  return issues;
}

// Distinctive sentences to look up by hand in Google Scholar.
export function searchSentences(paras, max = 12) {
  const r = refIndex(paras), list = [];
  for (const p of (r < 0 ? paras : paras.slice(0, r))) for (const s of p.text.match(/[^.!?]+(?:\.(?=\S)[^.!?]*)*[.!?]?/g) || []) {
    const w = s.replace(/\([^)]*\)|\[[^\]]*\]/g, '').trim().split(/\s+/);
    if (w.length < 12) continue;
    list.push({ id: p.id, text: s.trim(), score: w.filter(x => x.length > 7).length / w.length + Math.min(w.length, 30) / 60, phrase: w.slice(2, 13).join(' ').replace(/["“”]/g, '') });
  }
  return list.sort((a, b) => b.score - a.score).slice(0, max);
}
