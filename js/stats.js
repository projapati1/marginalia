// Counts for the whole document. Offline.
import { refIndex } from './paper.js';
import { sentences } from './habits.js';
import { words } from './diff.js';
const HEAD = /^\s*(?:(?:\d+|[IVX]+)(?:\.\d+)*[.)]?\s+)?(abstract|summary|project summary|introduction|background|literature review|(?:materials?|patients?) and methods|methods(?: and materials)?|methodology|experimental (?:section|procedures)|results(?: and discussion)?|discussion|conclusions?|specific aims|aims|objectives|significance|innovation|approach|research strategy|preliminary (?:data|results)|expected outcomes|timeline|budget(?: justification)?|limitations|acknowledge?ments|funding|data availability)\s*:?\s*$/i;
const syllables = w => { w = w.toLowerCase().replace(/[^a-z]/g, ''); if (w.length <= 3) return w ? 1 : 0; return Math.max(1, (w.replace(/(?:[^laeiouy]es|[^laeiouytd]ed|[^laeiouy]e)$/, x => x[0]).match(/[aeiouy]{1,2}/g) || []).length); };
export function statistics(paras, limit = 35) {
  const r = refIndex(paras), body = (r < 0 ? paras : paras.slice(0, r)).filter(p => p.text.trim()), sections = [{ name: 'Before the first heading', words: 0 }], all = [];
  for (const p of body) {
    const m = p.text.match(HEAD);
    if (m) { sections.push({ name: p.text.trim().replace(/:$/, ''), words: 0 }); continue; }
    sections[sections.length - 1].words += words(p.text);
    // A line with no full stop, such as a title or a table cell, is not a sentence.
    for (const s of sentences(p.text)) if (/[.?!]["'”’)\]]*$/.test(s.text)) all.push({ id: p.id, text: s.text, words: words(s.text) });
  }
  const n = all.reduce((a, s) => a + s.words, 0), syl = all.reduce((a, s) => a + (s.text.match(/[A-Za-z]+/g) || []).reduce((x, w) => x + syllables(w), 0), 0), alpha = all.reduce((a, s) => a + (s.text.match(/[A-Za-z]+/g) || []).length, 0);
  const perSentence = all.length ? n / all.length : 0;
  return { limit, sections: sections.filter((s, i) => i || s.words), words: sections.reduce((a, s) => a + s.words, 0), perSentence, ease: alpha ? 206.835 - 1.015 * perSentence - 84.6 * syl / alpha : 0, long: all.filter(s => s.words > limit).sort((a, b) => b.words - a.words) };
}
