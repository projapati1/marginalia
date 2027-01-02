// Runs the Harper grammar checker off the main thread, on this computer.
import { LocalLinter, Dialect } from './vendor/harper/index.js';
import { slimBinary } from './vendor/harper/slimBinary.js';
let ready, linter;
const boot = ({ words, english }) => ready = (async () => {
  linter = new LocalLinter({ binary: slimBinary, dialect: Dialect[english] ?? Dialect.American });
  await linter.setup();
  // Its remark about a long sentence hides every mistake inside that sentence, so app.js makes that remark itself.
  await linter.setLintConfig({ ...await linter.getLintConfig(), LongSentences: false });
  await linter.importWords(words);
})();
const utf16 = (text, i) => /[\ud800-\udfff]/.test(text) ? Array.from(text).slice(0, i).join('').length : i;
self.onmessage = async ({ data: { id, type, payload } }) => {
  try {
    let result = true;
    if (type === 'boot') await boot(payload);
    else { await ready; if (type === 'words') await linter.importWords(payload);
      if (type === 'lint') result = (await linter.lint(payload, { language: 'plaintext' })).map(l => {
        const s = l.span(), start = utf16(payload, s.start), end = utf16(payload, s.end), original = payload.slice(start, end);
        return { start, original, kind: l.lint_kind(), message: l.message(),
          suggestions: l.suggestions().map(x => x.kind() === 1 ? '' : x.kind() === 2 ? original + x.get_replacement_text() : x.get_replacement_text()).slice(0, 3) };
      }); }
    self.postMessage({ id, result });
  } catch (e) { self.postMessage({ id, error: String(e && e.message || e) }); }
};
