// Meaning-level checks without an embedding model: TF-IDF vectors and cosine similarity.
// Good enough to find near-duplicates, pages competing for one topic, off-topic pages and missing internal links.
import { words } from './util.js';
import { similarity } from './lint.js';

const STOP = new Set(('a an the and or but of for to in on with by from at as is are was were be been it its this that these those you your we our they their i he she not no yes can will would should could may might do does did have has had if then than so such into over under about more most other some any each all also just only very how what why when which who where there here out up down new get use using used make made one two per via vs every real free like need way time help without across work build'.split(' ')));
export const tokens = (text) => words(text.toLowerCase()).filter((w) => w.length > 2 && !STOP.has(w) && !/^\d+$/.test(w));

export function vectorise(docs) {
  const tfs = docs.map((d) => {
    const m = new Map();
    for (const t of tokens(d)) m.set(t, (m.get(t) || 0) + 1);
    return m;
  });
  const df = new Map();
  for (const m of tfs) for (const t of m.keys()) df.set(t, (df.get(t) || 0) + 1);
  const n = docs.length;
  return tfs.map((m) => {
    const v = [...m.entries()].map(([t, f]) => [t, (1 + Math.log(f)) * Math.log(1 + n / df.get(t))]).sort((a, b) => b[1] - a[1]).slice(0, 1000);
    const norm = Math.sqrt(v.reduce((s, [, w]) => s + w * w, 0)) || 1;
    return new Map(v.map(([t, w]) => [t, w / norm]));
  });
}
export function cosine(a, b) {
  const [s, l] = a.size < b.size ? [a, b] : [b, a];
  let dot = 0;
  for (const [t, w] of s) dot += w * (l.get(t) || 0);
  return dot;
}

/** pages: [{url, title, text, links:[{url}]}] with at least ~100 words of text. */
export function semantics(pages) {
  const docs = pages.filter((p) => p.text && p.wordCount >= 120);
  const out = { focus: null, offTopic: [], duplicates: [], competing: [], linkIdeas: [], coreTerms: [] };
  if (docs.length < 4) return out;
  const vecs = vectorise(docs.map((p) => `${p.title} ${p.title} ${p.text}`));

  // Site centroid: the "what is this site about" vector. Distance from it approximates topical drift.
  const centroid = new Map();
  for (const v of vecs) for (const [t, w] of v) centroid.set(t, (centroid.get(t) || 0) + w);
  const cn = Math.sqrt([...centroid.values()].reduce((s, w) => s + w * w, 0)) || 1;
  for (const [t, w] of centroid) centroid.set(t, w / cn);
  out.coreTerms = [...centroid.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([t]) => t);
  const focus = vecs.map((v) => cosine(v, centroid));
  const sortedF = [...focus].sort((a, b) => a - b);
  const median = sortedF[Math.floor(sortedF.length / 2)];
  out.focus = +(focus.reduce((s, x) => s + x, 0) / focus.length).toFixed(3);
  out.offTopic = docs.map((p, i) => ({ url: p.url, focus: +focus[i].toFixed(3) })).filter((p) => p.focus < median * 0.45).sort((a, b) => a.focus - b.focus).slice(0, 15);

  const linked = docs.map((p) => new Set((p.links || []).map((l) => l.url)));
  const ideas = [];
  for (let i = 0; i < docs.length; i++) {
    for (let j = i + 1; j < docs.length; j++) {
      const c = cosine(vecs[i], vecs[j]);
      if (c > 0.35) {
        const overlap = similarity(docs[i].text, docs[j].text);
        if (overlap > 0.4) out.duplicates.push({ a: docs[i].url, b: docs[j].url, overlap: +overlap.toFixed(2) });
        else if (c > 0.6) out.competing.push({ a: docs[i].url, b: docs[j].url, similarity: +c.toFixed(2) });
      }
      if (c > 0.12) {
        if (!linked[i].has(docs[j].url)) ideas.push({ from: docs[i].url, to: docs[j].url, similarity: +c.toFixed(2) });
        if (!linked[j].has(docs[i].url)) ideas.push({ from: docs[j].url, to: docs[i].url, similarity: +c.toFixed(2) });
      }
    }
  }
  // Keep the three strongest missing links per source page.
  const per = new Map();
  for (const x of ideas.sort((a, b) => b.similarity - a.similarity)) {
    const n = per.get(x.from) || 0;
    if (n < 3) {
      per.set(x.from, n + 1);
      out.linkIdeas.push(x);
    }
  }
  out.duplicates.sort((a, b) => b.overlap - a.overlap);
  out.competing.sort((a, b) => b.similarity - a.similarity);
  return out;
}
