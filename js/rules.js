// Offline rules for academic writing. They run on this computer and send nothing.
// Each rule: [pattern, suggestions (strings may use $1..), type, reason, optional "skip if the text before matches"]
export const GENERA = `Acetobacter Achromobacter Acidithiobacillus Acidovorax Acinetobacter Actinomyces Aeromonas Agrobacterium Alcaligenes Alternaria Arabidopsis Arthrobacter Aspergillus Azoarcus Azorhizobium Azospirillum Azotobacter Bacillus Bacteroides Bifidobacterium Bordetella Borrelia Botrytis Bradyrhizobium Brucella Burkholderia Caenorhabditis Campylobacter Candida Caulobacter Chlamydia Chromobacterium Citrobacter Clostridioides Clostridium Colletotrichum Corynebacterium Coxiella Cryptococcus Cupriavidus Danio Deinococcus Desulfovibrio Drosophila Enterobacter Enterococcus Erwinia Escherichia Flavobacterium Francisella Frankia Fusarium Gluconacetobacter Glycine Haemophilus Helicobacter Herbaspirillum Klebsiella Komagataella Lactobacillus Lactococcus Legionella Leptospira Leuconostoc Listeria Lysinibacillus Magnaporthe Mesorhizobium Methylobacterium Micrococcus Mycobacterium Mycoplasma Myxococcus Neisseria Neurospora Nicotiana Nitrobacter Nitrosomonas Nocardia Nostoc Ochrobactrum Oryza Paenibacillus Pantoea Paraburkholderia Pasteurella Penicillium Phytophthora Pichia Plasmodium Porphyromonas Priestia Prevotella Propionibacterium Proteus Providencia Pseudomonas Puccinia Pythium Ralstonia Rhizobium Rhizoctonia Rhizopus Rhodobacter Rhodococcus Rickettsia Saccharomyces Salmonella Schizosaccharomyces Sclerotinia Serratia Shewanella Shigella Sinorhizobium Solanum Sphingomonas Staphylococcus Stenotrophomonas Streptococcus Streptomyces Synechococcus Synechocystis Thermus Trichoderma Triticum Vibrio Xanthomonas Xylella Yersinia Zea Zymomonas`.split(/\s+/);
const EPITHETS = `coli aureus subtilis fluorescens aeruginosa putida brasilense chroococcum pneumoniae enterica cloacae cerevisiae tuberculosis typhimurium typhi faecalis faecium marcescens tumefaciens leguminosarum meliloti japonicum amyloliquefaciens licheniformis cereus megaterium thuringiensis polymyxa solanacearum oryzae syringae campestris oxysporum solani harzianum viride niger flavus fumigatus albicans thaliana sativa sativum aestivum mays lycopersicum tabacum cholerae parahaemolyticus monocytogenes difficile botulinum perfringens baumannii maltophilia cepacia vulgaris mirabilis agglomerans epidermidis pyogenes plantarum acidophilus elegans melanogaster rerio falciparum abortus melitensis pestis gonorrhoeae meningitidis influenzae pylori jejuni velezensis pumilus`.split(/\s+/);
export const SCIENCE_WORDS = `physicochemical culturable unculturable uncultured phytochemical phytochemicals bioinformatic organoleptic rhizobacteria rhizobacterium rhizosphere rhizospheric endophyte endophytes endophytic siderophore siderophores phytohormone phytohormones biofertilizer biofertilizers biocontrol bioinoculant bioinoculants phytopathogen phytopathogens phytopathogenic auxin auxins gibberellin gibberellins cytokinin cytokinins nitrogenase diazotroph diazotrophs diazotrophic solubilization solubilizing solubilize inoculant inoculants inoculum planktonic plasmid plasmids amplicon amplicons metagenome metagenomes metagenomic metagenomics transcriptome transcriptomic transcriptomics proteome proteomic proteomics metabolome metabolomic metabolomics microbiome microbiomes microbiota resistome phylogenetic phylogenomic qPCR agarose electrophoresis supernatant supernatants centrifuged homogenate homogenized lysate lysates autoclaved incubator bacteriophage bacteriophages prophage prophages virulence pathogenicity halotolerant thermophilic mesophilic psychrophilic saline-sodic exopolysaccharide exopolysaccharides lipopolysaccharide biofilm biofilms chitinase cellulase protease phosphatase catalase peroxidase dismutase chromatography spectrophotometer spectrophotometrically bioinformatics serovar serovars serotype serotypes biovar pathovar multidrug antimicrobials bioremediation biosurfactant biosurfactants indole indole-3-acetic al vitro vivo situ silico planta denovo deaminase Pikovskaya Pikovskaya's Tukey Tukey's Duncan's azurol chrome-azurol Luria Bertani Kirby Bauer Chattogram Chittagong BLASTn BLASTp Triton Tris Illumina Nanopore Qiagen GraphPad`.split(/\s+/);
export const DICTIONARY = [...GENERA, ...EPITHETS, ...SCIENCE_WORDS];
const GEN = new Set(GENERA);
const NOT_EPITHET = new Set('sp spp ssp subsp species strain strains isolate isolates and or was were is are has have had in on of from with by to cells cell biofilm biofilms culture cultures infection infections genome genomes population populations group groups gene genes colonies inoculation inoculated inoculant inoculants treatment treated growth produced produces can may did does also as at but for that the this which under after before showed shows grown counts agar broth medium using'.split(' '));

const W = (list, type, why) => list.trim().split('\n').map(l => { const [a, b] = l.split('=>'); return [new RegExp('\\b' + a.trim() + (/\w$/.test(a.trim()) ? '\\b' : ''), 'gi'), b.split('|').map(s => s.trim()), type, why]; });
const figure = /\b(?:Figs?\.?|Figures?|Tables?|Panels?|Schemes?|Supplementary)\s*(?:S?\d*\s*(?:,|and|-|–)\s*)?S?$/i;

const RULES = [
  ...W(`
in order to => to
due to the fact that => because
owing to the fact that => because
in spite of the fact that => although
despite the fact that => although
at this point in time => now
at the present time => currently
in the event that => if
for the purpose of => for
with the exception of => except
a large number of => many
a majority of => most
the majority of => most
a small number of => few
in close proximity to => near
has the ability to => can
have the ability to => can
is able to => can
are able to => can
was able to => could
were able to => could
in the absence of => without
prior to => before
subsequent to => after
in the vicinity of => near
on the basis of => based on
with regard to => about | regarding
with respect to => regarding
as a consequence of => because of
a total of => 
it has been shown that => 
it is well known that => 
it should be noted that => 
it is important to note that => 
it is worth noting that => 
it is interesting to note that => 
needless to say, => 
end result => result
final outcome => outcome
completely eliminated => eliminated
past history => history
each and every => each
first and foremost, => first,
carried out => performed | conducted`, 'Clarity', 'Shorter wording says the same thing.'),
  ...W(`
a lot of => many | much
lots of => many | much
kind of => somewhat
get rid of => remove | eliminate
got => obtained | received
bigger => larger
a bit => slightly
nowadays => currently
besides, => in addition,
don['’]t => do not
doesn['’]t => does not
didn['’]t => did not
can['’]t => cannot
couldn['’]t => could not
won['’]t => will not
wouldn['’]t => would not
shouldn['’]t => should not
isn['’]t => is not
aren['’]t => are not
wasn['’]t => was not
weren['’]t => were not
hasn['’]t => has not
haven['’]t => have not
we['’]ve => we have
we['’]re => we are`, 'Tone', 'Too informal for a paper or grant.'),
  ...W(`
proves that => suggests that | shows that | indicates that
proved that => suggested that | showed that | indicated that
prove that => suggest that | show that | indicate that
undoubtedly => probably | likely
without a doubt => 
for the first time ever => for the first time`, 'Tone', 'Strong claim. Hedge it unless your data fully support it.'),
  ...W(`
delves into => examines | investigates
delve into => examine | investigate
delving into => examining | investigating
in the realm of => in
in today['’]s world, => 
plays a crucial role in => is important for | contributes to
plays a pivotal role in => is important for | contributes to
plays a vital role in => is important for | contributes to
play a crucial role in => are important for | contribute to
play a pivotal role in => are important for | contribute to
play a vital role in => are important for | contribute to
a testament to => evidence of
rich tapestry of => range of
ever-evolving => changing
ever-growing => growing
paving the way for => enabling
pave the way for => enable
paves the way for => enables
shed light on => clarify | explain
sheds light on => clarifies | explains
leveraging => using
leverages => uses
underscores the importance of => shows the importance of
underscore the importance of => show the importance of
a myriad of => many
a plethora of => many
multifaceted => complex
groundbreaking => new | important
game-changing => important
holistic approach => combined approach`, 'Stock phrase', 'Overused phrase, common in AI-written text. Plain wording is more precise.'),
  [/\b(E|B|S|P|K|A|L|M|C|V|H|R)\.([a-z]{4,})\b/g, ['$1. $2'], 'Science', 'Put a space between the abbreviated genus and the species.', /[A-Za-z.]$/],
  [/(\d(?:[\d.,]*\d)?)\s?ml\b/g, ['$1 mL'], 'Science', 'American style for milliliters is mL, with a space after the number.'],
  [/(\d(?:[\d.,]*\d)?)\s?(?:[uμµ]l|uL)\b/g, ['$1 µL'], 'Science', 'Write microliters as µL, with a space after the number.'],
  [/(\d(?:[\d.,]*\d)?)\s?ug\b/g, ['$1 µg'], 'Science', 'Use the micro sign: µg.'],
  [/(\d(?:[\d.,]*\d)?)\s?um\b/g, ['$1 µm'], 'Science', 'Use the micro sign: µm.'],
  [/(\d(?:[\d.,]*\d)?)\s?(?:gms?|gram)\b/g, ['$1 g'], 'Science', 'The symbol for gram is g.'],
  [/(\d(?:[\d.,]*\d)?)\s?(?:hrs?|Hrs?)\b/g, ['$1 h'], 'Science', 'The symbol for hour is h.'],
  [/(\d(?:[\d.,]*\d)?)\s?(?:mins)\b/g, ['$1 min'], 'Science', 'The symbol for minutes is min, with no s.'],
  [/(\d(?:[\d.,]*\d)?)\s?secs?\b/g, ['$1 s'], 'Science', 'The symbol for second is s.'],
  [/(\d(?:[\d.,]*\d)?)\s+C\b(?![-.\w])/g, ['$1 °C'], 'Science', 'Add the degree sign.', figure],
  [/(\d(?:[\d.,]*\d)?)\s?(?:deg|degrees?) C\b/g, ['$1 °C'], 'Science', 'Use the degree sign.'],
  [/(\d(?:[\d.,]*\d)?)(mg|kg|g|ng|µg|mL|ml|µL|mM|µM|nM|cm|mm|nm|µm|bp|kb|kDa|rpm|min|h)\b/g, ['$1 $2'], 'Science', 'Put a space between a number and its unit.', figure],
  [/(\d(?:[\d.,]*\d)?)\s+%/g, ['$1%'], 'Science', 'No space before the percent sign in American style.'],
  [/\b[Dd]ata (is|was|shows|suggests|indicates)\b/g, null, 'Grammar', 'In scientific writing, “data” is usually plural.'],
];
const PLURAL = { is: 'are', was: 'were', has: 'have', does: 'do' };
const plural = v => PLURAL[v] || v.replace(/s$/, '');
const MANY = /\b(bacteria|strains|isolates|cultures|samples|results|findings|mechanisms|cells|plants|genes|treatments|studies|experiments|observations|authors|colonies|inoculants|PGPB|PGPR)( \([A-Z]+\))? (is|was|has|does|plays|shows|suggests|indicates|demonstrates|confirms|supports|remains|increases|reduces|produces|requires|improves)\b/g;

export function academicLints(text, english = 'American') {
  const out = [];
  const add = (start, original, suggestions, type, message, group = type + ': ' + message) => {
    suggestions = suggestions.map(s => {
      const cap = /^[A-Z]/.test(original) && s && /^[a-z]/.test(s) && type !== 'Science';
      return cap ? s[0].toUpperCase() + s.slice(1) : s;
    });
    out.push({ start, original, suggestions, type, message, group, source: 'rule' });
  };
  for (const [re, sug, type, why, skip] of RULES) {
    if (english !== 'American' && /^American style for milliliters/.test(why)) continue;      // ml is fine elsewhere
    re.lastIndex = 0;
    for (let m; (m = re.exec(text));) {
      if (skip && skip.test(text.slice(Math.max(0, m.index - 24), m.index))) continue;
      const s = sug ? sug.map(x => x.replace(/\$(\d)/g, (_, k) => m[k] || '')) : [m[0].replace(/\w+$/, plural)];
      if (s.length === 1 && s[0] === m[0]) continue;
      add(m.index, m[0], s, type, why);
    }
  }
  for (const m of text.matchAll(MANY)) {
    // "The growth of these bacteria was" is correct, so leave phrases after a preposition alone.
    if (/\b(?:of|in|for|from|by|with|to|among|between|on|and|each|that|within|against|using)\s+(?:[\w-]+\s+){0,4}$/i.test(text.slice(Math.max(0, m.index - 60), m.index).split(/[.;,:]\s/).pop())) continue;
    const v = m[3]; add(m.index + m[0].length - v.length, v, [plural(v)], 'Grammar', `“${m[1]}” is plural, so the verb should be too.`, 'Grammar: Plural subject with a singular verb');
  }
  for (const m of text.matchAll(/\b([A-Z][a-z]+) ([A-Z][a-z]{3,})\b/g))
    if (GEN.has(m[1]) && EPITHETS.includes(m[2].toLowerCase())) add(m.index, m[0], [m[1] + ' ' + m[2].toLowerCase()], 'Science', 'Species names start with a small letter.');
  for (const m of text.matchAll(/\b([a-z]+) ([a-z]{4,})\b/g)) {
    const g = m[1][0].toUpperCase() + m[1].slice(1);
    if (GEN.has(g) && EPITHETS.includes(m[2])) add(m.index, m[0], [g + ' ' + m[2]], 'Science', 'Genus names start with a capital letter.');
  }
  return out.map(l => fillEmpty(text, l));
}

// A suggestion that deletes words needs something visible to show: carry the next word along.
export function fillEmpty(text, l) {
  if (!l.suggestions.includes('')) return l;
  const rest = text.slice(l.start + l.original.length), m = rest.match(/^[\s,]*([^\s]+)/);
  if (!m) return { ...l, suggestions: l.suggestions.filter(Boolean) };
  let next = m[1];
  if (/^[A-Z]/.test(l.original)) next = next[0].toUpperCase() + next.slice(1);
  const glue = rest.match(/^[\s,]*/)[0];
  return { ...l, original: l.original + m[0], suggestions: l.suggestions.map(s => s ? s + glue + m[1] : next) };
}

// Things a general spell-checker wrongly flags in microbiology.
// List numbers such as (i) or ii), and degrees such as Ph.D. or M.Sc., which the grammar engine takes for mistakes.
export function isLabel(text, start, word) {
  const end = start + word.length;
  if (/^[ivx]+$/i.test(word) && text[end] === ')' && /(?:^|[\s(])$/.test(text.slice(0, start))) return true;
  for (const m of text.matchAll(/\b(?:Ph|D|M|B)\.\s?(?:D|Sc|S|A|Phil|Pharm|Eng|Ed|V\.M)\.?/g)) if (start < m.index + m[0].length && end > m.index) return true;
  return /^[a-z]/.test(word) && /\b(?:Ph|D|M|B)\.\s?(?:D|Sc|S|A|Phil|Pharm|Eng|Ed)\.,?\s$/.test(text.slice(0, start));
}
export function isScienceToken(text, start, word) {
  if (/\d/.test(word) || /[a-z][A-Z]/.test(word) || /^[A-Z]{2,}s?$/.test(word)) return true;
  if (/(?:aceae|ales|bacteria|bacterium|mycota|viridae|omics|otrophs?|phyta)$/i.test(word)) return true;
  if (/^[A-Z]\.?$/.test(word) || /^[a-z]{4,}ases?$/.test(word)) return true;
  // Author names in citations: Rahman et al., (Haque and Smith, 2019), Khan (2020)
  const after = text.slice(start + word.length);
  if (/^[A-Z\u00C0-\u00DE]/.test(word) && (/^\s+et\s+al\b/.test(after) || /^\s*\(?(?:19|20)\d\d/.test(after) || /^(?:,|\s+(?:and|&)\s+[A-Z][^\s,()]+,?)?\s*\(?(?:19|20)\d\d/.test(after) || (/\b[A-Z][^\s,()]+\s+(?:and|&)\s$/.test(text.slice(0, start)) && /^,?\s*\(?(?:19|20)\d\d/.test(after)))) return true;
  const before = text.slice(0, start).match(/(\S+)\s$/);
  return !!before && (GEN.has(before[1].replace(/[^\w]/g, '')) || /^\(?[A-Z]\.$/.test(before[1])) && /^[a-z]+$/.test(word) && !NOT_EPITHET.has(word);
}

export function speciesIn(text) {
  const out = [];
  for (const m of text.matchAll(/\b([A-Z][a-z]+|[A-Z]\.) ([a-z]{4,})\b/g))
    if ((GEN.has(m[1]) && !NOT_EPITHET.has(m[2])) || (m[1].length === 2 && EPITHETS.includes(m[2]))) out.push({ start: m.index, name: m[0], genus: m[1], epithet: m[2] });
  for (const m of text.matchAll(/\b([A-Z][a-z]+)(?= (?:spp?\.|species|strains?|isolates?)(?!\w))/g))
    if (GEN.has(m[1])) out.push({ start: m.index, name: m[1], genus: m[1], epithet: '' });
  return out;
}

export function dropOverlaps(lints) {
  const keep = [];
  // A remark about a whole sentence gives way to precise ones inside it.
  for (const l of [...lints.filter(l => l.original.length <= 80), ...lints.filter(l => l.original.length > 80)]) if (!keep.some(k => l.start < k.start + k.original.length && k.start < l.start + l.original.length)) keep.push(l);
  return keep.sort((a, b) => a.start - b.start);
}
