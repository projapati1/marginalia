// Reads and changes the open Word document.
const has = v => Office.context.requirements.isSetSupported('WordApi', v);
const COLOR = { Spelling: 'Red', Grammar: 'Blue', Clarity: 'Green', Tone: 'Lavender', Science: 'Berry', 'Stock phrase': 'Lavender' };
const norm = s => s.replace(/[‘’]/g, "'").replace(/[“”]/g, '"');
const count = (text, find, before) => { let n = 0, i = -1; text = norm(text); find = norm(find); while ((i = text.indexOf(find, i + 1)) >= 0 && i < before) { n++; i += find.length - 1; } return n; };
// Word 2024 accepts highlight() without an error but often draws nothing (office-js issue 6168), so never promise that marks are visible there.
const NEEDS_365 = 'Word only underlines these in the text with a Microsoft 365 subscription. Click a word in your document to see its suggestion here.';
const query = s => s.replace(/\^/g, '^^');

export function wordAdapter() {
  const okTrack = has('1.4'), okIds = has('1.6'), okText = has('1.7');
  // How suggestions are shown in the text. 'underline' is Word's own feature for add-ins, with a pop-up, and needs a Microsoft 365 subscription.
  // Office 2024 and other one-time licenses say they have it and then answer NotImplemented, so 'highlight' is used there. Neither changes the document.
  let how = has('1.8') ? 'underline' : '', markProblem = how ? '' : 'This version of Word cannot show suggestions in the text.', failures = 0;
  const why = e => e.code || e.message;
  const giveUp = e => { how = ''; markProblem = 'Word did not allow suggestions to be shown in the text (' + why(e) + ').'; };
  const byAnnotation = new Map();
  const para = (ctx, id) => ctx.document.getParagraphByUniqueLocalId(id);

  async function read(ctx, collection) {
    collection.load('items/text,items/uniqueLocalId'); await ctx.sync();
    const t = okText ? collection.items.map(p => p.getText()) : null;
    if (t) await ctx.sync();
    return collection.items.map((p, i) => ({ id: p.uniqueLocalId, text: t ? t[i].value : p.text }));
  }
  // Finds the exact range for text at a known position, skipping text already marked as deleted.
  async function piece(ctx, p, text, start, s) {
    const hits = p.search(query(s), { matchCase: true }); hits.load('items'); await ctx.sync();
    let items = hits.items;
    if (okTrack && items.length > 1) {
      const now = items.map(r => r.getReviewedText('Current')); await ctx.sync();
      items = items.filter((r, i) => norm(now[i].value) === norm(s));
    }
    const r = items[count(text, s, start)];
    if (!r) throw new Error('That text could not be found in Word. It may have changed.');
    return r;
  }
  async function locate(ctx, p, text, start, s) {
    if (s.length <= 200) return piece(ctx, p, text, start, s);
    const a = await piece(ctx, p, text, start, s.slice(0, 120)), from = s.length - 120;
    return a.expandTo(await piece(ctx, p, text, start + from, s.slice(from)));
  }
  // The same search for several pieces of one paragraph at once. Pieces that cannot be found are left out.
  async function pieces(ctx, p, text, lints) {
    const short = lints.filter(l => l.original.length <= 200), hits = short.map(l => { const h = p.search(query(l.original), { matchCase: true }); h.load('items'); return h; });
    await ctx.sync();
    const now = hits.map(h => okTrack && h.items.length > 1 ? h.items.map(r => r.getReviewedText('Current')) : null);
    if (now.some(Boolean)) await ctx.sync();
    const out = hits.map((h, i) => (now[i] ? h.items.filter((_, k) => norm(now[i][k].value) === norm(short[i].original)) : h.items)[count(text, short[i].original, short[i].start)]);
    for (const l of lints) if (l.original.length > 200) try { out.push(await locate(ctx, p, text, l.start, l.original)); } catch {}
    return out.filter(Boolean);
  }
  const textOf = async (ctx, p) => { if (okText) { const t = p.getText(); await ctx.sync(); return t.value; } p.load('text'); await ctx.sync(); return p.text; };

  return {
    kind: 'word', ready: okIds,
    get marks() { return !!how; }, get how() { return how; }, get markProblem() { return markProblem; },
    all: () => Word.run(ctx => read(ctx, ctx.document.body.paragraphs)),
    selected: () => Word.run(ctx => read(ctx, ctx.document.getSelection().paragraphs)),
    selection: () => Word.run(async ctx => { const r = ctx.document.getSelection(), ps = r.paragraphs; r.load('text'); ps.load('items/text'); await ctx.sync(); return { text: r.text, around: ps.items.length ? ps.items[0].text : '' }; }),
    one: ids => Word.run(async ctx => { const out = []; for (const id of ids) try { out.push({ id, text: await textOf(ctx, para(ctx, id)) }); } catch { out.push({ id, text: null }); } return out; }),

    apply: (id, edits, track) => Word.run(async ctx => {
      const p = para(ctx, id), text = await textOf(ctx, p), doc = ctx.document;
      for (const e of edits) if (norm(text.slice(e.start, e.start + e.original.length)) !== norm(e.original)) throw new Error('This paragraph changed since it was checked. Check again first.');
      let old;
      if (okTrack) { doc.load('changeTrackingMode'); await ctx.sync(); old = doc.changeTrackingMode; if (track) { doc.changeTrackingMode = 'TrackAll'; await ctx.sync(); } }
      try {
        for (const e of [...edits].sort((a, b) => b.start - a.start)) {
          const r = await locate(ctx, p, text, e.start, e.original);
          if (e.replacement) r.insertText(e.replacement, 'Replace'); else r.delete();
          await ctx.sync();
        }
      } finally { if (okTrack && track && old !== 'TrackAll') { doc.changeTrackingMode = old; await ctx.sync(); } }
      return textOf(ctx, p);
    }),

    show: (id, s) => Word.run(async ctx => {
      const p = para(ctx, id);
      if (!s) { p.select(); return ctx.sync(); }
      const h = p.search(query(s.slice(0, 200)), { matchCase: true }); h.load('items'); await ctx.sync();
      (h.items[0] || p).select(); await ctx.sync();
    }),

    // Shows the suggestions of one paragraph in the document. Returns false if this should be tried again in another way.
    async mark(id, lints, expected) {
      if (!how) return true;
      const mode = how;
      try {
        await Word.run(async ctx => {
          const p = para(ctx, id);
          if (await textOf(ctx, p) !== expected) return;      // edited since: a new check is on its way
          if (mode === 'highlight') {
            p.getRange('Content').removeHighlight();
            if (lints.length) (await pieces(ctx, p, expected, lints)).forEach(r => r.highlight());
            return ctx.sync();
          }
          const old = p.getAnnotations(); old.load('items/id'); await ctx.sync();
          old.items.forEach(a => { byAnnotation.delete(a.id); a.delete(); });
          if (lints.length) {
            const r = p.insertAnnotations({ critiques: lints.map(l => ({ colorScheme: COLOR[l.type] || 'Green', start: l.start, length: l.original.length,
              popupOptions: { brandingTextResourceId: 'Marg.Brand', titleResourceId: 'Marg.' + l.type.replace(/\W/g, ''), subtitleResourceId: 'Marg.Subtitle', suggestions: l.suggestions.slice(0, 3) } })) });
            await ctx.sync();
            r.value.forEach((a, i) => byAnnotation.set(a, lints[i]));
          } else await ctx.sync();
        });
        failures = 0; return true;
      } catch (e) {
        if (/ItemNotFound/i.test(e.code || '')) return true;
        console.error(e);
        const never = /NotImplemented|ApiNotFound|NotSupported|AccessDenied/i.test(e.code || '');
        if (!never && ++failures < 3) return true;            // one odd paragraph should not switch it off everywhere
        failures = 0;
        if (mode === 'underline') { how = 'highlight'; markProblem = NEEDS_365; return false; }
        giveUp(e); return true;
      }
    },
    unmark: () => Word.run(async ctx => {
      const body = ctx.document.body;
      if (has('1.8')) try { body.getRange('Content').removeHighlight(); await ctx.sync(); } catch (e) { console.error(e); }
      if (how === 'underline' && byAnnotation.size) { const ps = body.paragraphs; ps.load('items'); await ctx.sync(); const all = ps.items.map(p => { const a = p.getAnnotations(); a.load('items/id'); return a; }); await ctx.sync(); all.forEach(a => a.items.forEach(x => x.delete())); await ctx.sync(); byAnnotation.clear(); }
    }),
    // Where the cursor is: the paragraph, and how far into its text.
    cursor: () => Word.run(async ctx => {
      const sel = ctx.document.getSelection(), ps = sel.paragraphs, p = ps.getFirst(), from = p.getRange('Start');
      const parts = [sel.getRange('Start'), sel.getRange('End')].map(x => from.expandTo(x));
      ps.load('items'); p.load('uniqueLocalId'); parts.forEach(r => r.load('text')); const now = okTrack ? parts.map(r => r.getReviewedText('Current')) : null; await ctx.sync();
      const [at, to] = parts.map((r, i) => (now ? now[i].value : r.text).length);
      return { id: p.uniqueLocalId, at, to, many: ps.items.length > 1 };
    }),
    async watch({ changed, popup, moved }) {
      if (!okIds) return;
      await Word.run(async ctx => {
        ctx.document.onParagraphChanged.add(async a => changed(a.uniqueLocalIds || []));
        ctx.document.onParagraphAdded.add(async a => changed(a.uniqueLocalIds || []));
        await ctx.sync();
      });
      Office.context.document.addHandlerAsync(Office.EventType.DocumentSelectionChanged, moved);
      if (how === 'underline') try { await Word.run(async ctx => {
        ctx.document.onAnnotationPopupAction.add(async a => { const l = byAnnotation.get(a.id); if (l) popup(l, a.action === 'Accept', a.critiqueSuggestion); });
        await ctx.sync();
      }); } catch (e) { console.error(e); how = 'highlight'; markProblem = NEEDS_365; }
    },

    // Which of these names are not in italics?
    notItalic: list => Word.run(async ctx => {
      const out = [];
      for (const x of list) try { const r = await locate(ctx, para(ctx, x.id), x.text, x.start, x.name); r.load('font/italic'); await ctx.sync(); if (r.font.italic !== true) out.push(x); } catch {}
      return out;
    }),
    italicize: list => Word.run(async ctx => { let n = 0; for (const x of list) try { const r = await locate(ctx, para(ctx, x.id), x.text, x.start, x.name); r.font.italic = true; await ctx.sync(); n++; } catch {} return n; }),
  };
}
