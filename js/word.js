// Reads and changes the open Word document.
const has = v => Office.context.requirements.isSetSupported('WordApi', v);
const COLOR = { Spelling: 'Red', Grammar: 'Blue', Clarity: 'Green', Tone: 'Lavender', Science: 'Berry', 'Stock phrase': 'Lavender' };
const norm = s => s.replace(/[‘’]/g, "'").replace(/[“”]/g, '"');
const count = (text, find, before) => { let n = 0, i = -1; text = norm(text); find = norm(find); while ((i = text.indexOf(find, i + 1)) >= 0 && i < before) { n++; i += find.length - 1; } return n; };
const query = s => s.replace(/\^/g, '^^');

export function wordAdapter() {
  const okTrack = has('1.4'), okIds = has('1.6'), okText = has('1.7');
  let marks = has('1.8'), markProblem = marks ? '' : 'This version of Word does not support underlines from add-ins.';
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
  const textOf = async (ctx, p) => { if (okText) { const t = p.getText(); await ctx.sync(); return t.value; } p.load('text'); await ctx.sync(); return p.text; };

  return {
    kind: 'word', ready: okIds,
    get marks() { return marks; }, get markProblem() { return markProblem; },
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

    // Underlines. If Word refuses once, stop trying and keep using the panel.
    async mark(id, lints) {
      if (!marks) return;
      try {
        await Word.run(async ctx => {
          const p = para(ctx, id), old = p.getAnnotations(); old.load('items/id'); await ctx.sync();
          old.items.forEach(a => { byAnnotation.delete(a.id); a.delete(); });
          if (lints.length) {
            const r = p.insertAnnotations({ critiques: lints.map(l => ({ colorScheme: COLOR[l.type] || 'Green', start: l.start, length: l.original.length,
              popupOptions: { brandingTextResourceId: 'Marg.Brand', titleResourceId: 'Marg.' + l.type.replace(/\W/g, ''), subtitleResourceId: 'Marg.Subtitle', suggestions: l.suggestions.slice(0, 3) } })) });
            await ctx.sync();
            r.value.forEach((a, i) => byAnnotation.set(a, lints[i]));
          } else await ctx.sync();
        });
      } catch (e) {
        if (/ItemNotFound/i.test(e.code || '')) return;
        marks = false; markProblem = 'Word did not allow underlines here (' + (e.code || e.message) + ').';
      }
    },
    async watch({ changed, popup }) {
      if (!okIds) return;
      await Word.run(async ctx => {
        ctx.document.onParagraphChanged.add(async a => changed(a.uniqueLocalIds || []));
        ctx.document.onParagraphAdded.add(async a => changed(a.uniqueLocalIds || []));
        await ctx.sync();
      });
      if (marks) try { await Word.run(async ctx => {
        ctx.document.onAnnotationPopupAction.add(async a => { const l = byAnnotation.get(a.id); if (l) popup(l, a.action === 'Accept', a.critiqueSuggestion); });
        await ctx.sync();
      }); } catch (e) { marks = false; markProblem = 'Word did not allow underlines here (' + (e.code || e.message) + ').'; }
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
