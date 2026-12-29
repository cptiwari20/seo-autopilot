// Compare one page or draft with the pages that already rank: subjects, questions, length and format it lacks.
import fs from 'node:fs';
import { get, normalizeSite, words } from './util.js';
import { parsePage } from './page.js';
import { parseMarkdown } from './lint.js';
import { tokens } from './semantic.js';

const isQ = (t) => /\?$/.test(t) || /^(how|what|why|when|which|who|where|can|should|is|are|does|do)\b/i.test(t);
// Dates, web-address fragments and page furniture are shared by most pages and say nothing about the subject.
const NOISE = new Set('january february march april june july august september october november december com org net www http https html cookie cookies privacy share menu read minutes updated published author subscribe newsletter'.split(' '));
const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] || 0;

async function load(src) {
  if (/\.(md|mdx)$/i.test(src) && fs.existsSync(src)) {
    const { fm, body } = parseMarkdown(fs.readFileSync(src, 'utf8'));
    const text = body.replace(/```[\s\S]*?```/g, ' ').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[#>*_`|]/g, ' ');
    return { src, title: fm.title || '', text, wordCount: words(text).length, headings: [...body.matchAll(/^#{2,4}\s+(.+?)\s*#*$/gm)].map((m) => m[1]), table: /^\|.+\|\s*$/m.test(body) };
  }
  const r = await get(normalizeSite(src));
  if (r.status !== 200) return { src, error: r.error || `HTTP ${r.status}` };
  const p = parsePage(r.body, r.finalUrl);
  if (p.wordCount < 100) return { src, error: 'almost no readable text (rendered with JavaScript, or blocked)' };
  return { src, title: p.title, text: p.text, wordCount: p.wordCount, headings: p.headings.filter((h) => h.level > 1).map((h) => h.text), table: p.hasTable };
}
const terms = (text) => {
  const t = tokens(text).filter((w) => !NOISE.has(w));
  const m = new Map();
  const add = (k) => m.set(k, (m.get(k) || 0) + 1);
  t.forEach((w, i) => { add(w); if (t[i + 1] && t[i + 1] !== w) add(`${w} ${t[i + 1]}`); });
  return m;
};

export async function optimize(target, rivals) {
  const [me, ...them] = await Promise.all([target, ...rivals].map(load));
  if (me.error) throw new Error(`Could not read ${target}: ${me.error}`);
  const ok = them.filter((p) => !p.error);
  if (!ok.length) throw new Error(`None of the comparison pages could be read: ${them.map((p) => `${p.src} (${p.error})`).join(', ')}`);
  const mine = terms(`${me.title} ${me.headings.join(' ')} ${me.text}`);
  const count = new Map();
  for (const p of ok) for (const [t, n] of terms(p.text)) if (n >= 2) { const e = count.get(t) || { term: t, pages: 0, uses: 0 }; e.pages++; e.uses += n; count.set(t, e); }
  // A subject counts when most of the ranking pages use it. With one page to compare, repeated use has to do.
  const need = ok.length === 1 ? 1 : Math.max(2, Math.ceil(ok.length / 2));
  let shared = [...count.values()].filter((e) => e.pages >= need && (ok.length > 1 || e.uses >= 4)).sort((a, b) => b.pages - a.pages || b.uses - a.uses).slice(0, 60);
  shared = shared.filter((e) => e.term.includes(' ') || !shared.some((o) => o.term.includes(' ') && o.term.split(' ').includes(e.term) && o.uses >= e.uses * 0.8));
  const has = (t) => mine.has(t) || t.split(' ').every((w) => mine.has(w) || mine.has(w.replace(/s$/, '')) || mine.has(w + 's'));
  const missing = shared.filter((e) => !has(e.term));
  const known = me.headings.map((h) => new Set(tokens(h)));
  const covered = (h) => { const t = tokens(h); return !t.length || known.some((k) => t.filter((w) => k.has(w)).length / t.length >= 0.6); };
  const questions = [...new Set(ok.flatMap((p) => p.headings.filter((h) => isQ(h) && !covered(h))))].slice(0, 20);
  return {
    target, title: me.title, wordCount: me.wordCount, medianWords: median(ok.map((p) => p.wordCount)), coverage: shared.length ? Math.round((100 * (shared.length - missing.length)) / shared.length) : 100,
    shared: shared.length, missing, questions, tableGap: !me.table && ok.filter((p) => p.table).length >= need,
    pages: them.map((p) => ({ url: p.src, title: p.title, words: p.wordCount, error: p.error })),
  };
}
export function optimizeMarkdown(r) {
  return `# Content comparison: ${r.title || r.target}\n\n${r.target}\n\nThis page covers **${r.coverage}%** of the ${r.shared} subjects the compared pages share. It has ${r.wordCount} words; theirs have a median of ${r.medianWords}. Coverage is a word match, not a ranking prediction, and matching length is not a goal in itself.\n\n## Subjects they cover that this page does not\n\nAdd one only where it helps the reader and you have something true to say. Do not copy their wording.\n\n${r.missing.slice(0, 30).map((m) => `- **${m.term}** (${m.pages} of ${r.pages.filter((p) => !p.error).length} pages)`).join('\n') || '_none_'}\n\n## Questions they answer\n\n${r.questions.map((q) => `- ${q}`).join('\n') || '_none_'}\n${r.tableGap ? '\nMost of these pages use a comparison table and this one has none.\n' : ''}\n## Pages compared\n\n${r.pages.map((p) => `- ${p.url} ${p.error ? `(not read: ${p.error})` : `(${p.words} words)`}`).join('\n')}\n`;
}
