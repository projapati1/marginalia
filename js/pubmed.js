// Looks for papers in PubMed. Sends only the words in the search box, and only when you press Search.
import { speciesIn } from './rules.js';
const API = 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils/';
const STOP = new Set('a an the and or but nor so of in on at to for from by with without within into onto over under between among through during before after above below than then that this these those there their its it he she they we our us you your i is are was were be been being has have had do does did can could may might must shall should will would not no as if when while where which who whom whose what how why all any both each few more most other some such only own same too very also however therefore thus hence moreover furthermore although because since about against per via et al using used use uses show shows showed shown suggest suggests suggested indicate indicates indicated report reported reports found find finds study studies result results data effect effects increase increased increases decrease decreased decreases improve improves improved important significant significantly high higher highest low lower lowest many much several recent recently known often known well new role plays play help helps helped assist assists enhance enhances enhanced promote promotes promoted reduce reduces reduced reduction limit limits limited affect affects affected cause causes caused lead leads led make makes made provide provides provided measure measured test tested include includes including under'.split(' '));
export function keywords(sentence, max = 6) {
  const clean = sentence.replace(/\([^)]*\b(?:19|20)\d\d[^)]*\)|\[[\d,\s–-]+\]/g, ' '), out = [];
  for (const s of speciesIn(clean)) { const q = `"${s.name}"`; if (!out.includes(q)) out.push(q); }
  const rest = speciesIn(clean).reduce((t, s) => t.replace(s.name, ' '), clean);
  const w = [...new Set((rest.match(/[\p{L}][\p{L}\d-]{2,}/gu) || []).map(x => /^[A-Z][a-z]/.test(x) ? x.toLowerCase() : x).filter(x => !STOP.has(x.toLowerCase())))];
  return [...out.slice(0, 2), ...w].slice(0, max);
}
async function get(path) {
  let r; try { r = await fetch(API + path); } catch { throw new Error('Could not reach PubMed. Check your internet connection, or whether your network blocks eutils.ncbi.nlm.nih.gov.'); }
  if (!r.ok) throw new Error(r.status === 429 ? 'PubMed is asking for a short pause. Try again in a few seconds.' : 'PubMed returned an error (' + r.status + ').');
  return r.json();
}
const plain = s => { const d = new DOMParser().parseFromString(String(s || ''), 'text/html'); return d.body.textContent.trim(); };
export async function searchPubMed(q, max = 8) {
  let terms = q.match(/"[^"]+"|\S+/g) || [], dropped = [], ids = [];
  // PubMed wants every word to match. If that finds fewer than three papers, leave out the last word and try again, at most four times.
  for (let i = 0; i < 5; i++) {
    const j = await get(`esearch.fcgi?db=pubmed&retmode=json&sort=relevance&retmax=${max}&term=${encodeURIComponent(terms.join(' '))}`);
    const more = (j.esearchresult && j.esearchresult.idlist || []).filter(x => /^\d+$/.test(x));
    ids = [...new Set([...ids, ...more])].slice(0, max);
    if (ids.length >= 3 || terms.length < 3 || i === 4) break;
    dropped.unshift(terms.pop()); await new Promise(r => setTimeout(r, 400));
  }
  const res = { used: terms.join(' '), dropped, papers: [] };
  if (!ids.length) return res;
  const j = (await get(`esummary.fcgi?db=pubmed&retmode=json&id=${ids.join(',')}`)).result || {};
  res.papers = ids.map(id => j[id]).filter(x => x && !x.error).map(x => {
    const names = (x.authors || []).map(a => plain(a.name)), title = plain(x.title), journal = plain(x.source), year = (String(x.pubdate).match(/\d{4}/) || [''])[0], doi = ((x.articleids || []).find(a => a.idtype === 'doi') || {}).value;
    return { id: x.uid, title, journal, year, authors: names.length > 3 ? names[0] + ' et al' : names.join(', ') || 'No authors listed',
      reference: `${names.join(', ')}. ${year}. ${title} ${journal}${x.volume ? ' ' + x.volume : ''}${x.issue ? '(' + x.issue + ')' : ''}${x.pages ? ':' + x.pages : ''}.${doi ? ' https://doi.org/' + doi : ''} PMID: ${x.uid}` };
  });
  return res;
}
