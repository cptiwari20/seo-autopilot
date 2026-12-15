// Quality gate for Markdown posts. A draft that fails must not be published.
// The rules encode "answer first, cite sources, say something original, do not mass-produce".
import fs from 'node:fs';
import path from 'node:path';
import { words } from './util.js';

export function parseMarkdown(src) {
  const fm = {};
  let body = src;
  const m = src.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (m) {
    body = src.slice(m[0].length);
    for (const line of m[1].split(/\r?\n/)) {
      const kv = line.match(/^([A-Za-z_][\w-]*)\s*:\s*(.*)$/);
      if (kv) fm[kv[1]] = kv[2].trim().replace(/^["']|["']$/g, '');
    }
  }
  return { fm, body };
}

const plain = (md) => md.replace(/```[\s\S]*?```/g, ' ').replace(/!\[[^\]]*\]\([^)]*\)/g, ' ').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[#>*_`|~-]/g, ' ');
function shingles(text, n = 5) {
  const w = words(text.toLowerCase());
  const s = new Set();
  for (let i = 0; i + n <= w.length; i++) s.add(w.slice(i, i + n).join(' '));
  return s;
}
export function similarity(a, b) {
  const A = shingles(a), B = shingles(b);
  if (!A.size || !B.size) return 0;
  let inter = 0;
  for (const x of A) if (B.has(x)) inter++;
  return inter / (A.size + B.size - inter);
}

export function lintPost(file, { siteHost = '', maxPostsPerWeek = 2, minWords = 700, brand = '' } = {}) {
  const src = fs.readFileSync(file, 'utf8');
  const { fm, body } = parseMarkdown(src);
  const text = plain(body);
  const wc = words(text).length;
  const errors = [];
  const warnings = [];
  const req = (ok, msg) => !ok && errors.push(msg);
  const sug = (ok, msg) => !ok && warnings.push(msg);

  // Front matter
  req(fm.title, 'Front matter needs a title.');
  sug(!fm.title || fm.title.length <= 60, `Title is ${fm.title?.length} characters; keep it to 60.`);
  req(fm.description, 'Front matter needs a description (the meta description).');
  sug(!fm.description || (fm.description.length >= 110 && fm.description.length <= 160), `Description is ${fm.description?.length} characters; aim for 120–160.`);
  req(fm.author, 'Front matter needs a named human author. Anonymous posts fail the authorship check.');
  req(fm.date || fm.pubDate || fm.publishedAt, 'Front matter needs a date.');

  req(fm.original && fm.original.length >= 20, 'Front matter needs "original:" — one line naming what this post contains that no other page does (own data, a test you ran, a screenshot, a worked example). If there is nothing, the post should not exist.');
  // Structure
  req(wc >= minWords, `Only ${wc} words; minimum is ${minWords}. Add substance, not padding.`);
  const lines = body.split(/\r?\n/);
  const heads = lines.map((l, i) => ({ m: l.match(/^(#{2,4})\s+(.+?)\s*#*$/), i })).filter((h) => h.m).map((h) => ({ level: h.m[1].length, text: h.m[2], i: h.i }));
  const h2 = heads.filter((h) => h.level === 2);
  req(h2.length >= 3, `Only ${h2.length} H2 sections; use at least 3.`);
  const isQ = (t) => /\?$/.test(t) || /^(how|what|why|when|which|who|where|can|should|is|are|does|do)\b/i.test(t);
  const qShare = heads.length ? heads.filter((h) => isQ(h.text)).length / heads.length : 0;
  req(qShare >= 0.4, `${Math.round(qShare * 100)}% of headings are questions; at least 40% should be phrased the way a buyer asks.`);

  // Answer first: the paragraph right under each H2 must be a short direct answer.
  const slow = [];
  for (const h of h2) {
    let j = h.i + 1;
    while (j < lines.length && !lines[j].trim()) j++;
    const para = [];
    while (j < lines.length && lines[j].trim() && !/^#{1,6}\s/.test(lines[j])) para.push(lines[j++]);
    const first = para.join(' ');
    const n = words(plain(first)).length;
    if (/^(\||[-*]\s|\d+\.\s|!\[|```)/.test(first.trim()) || n < 12 || n > 90) slow.push(`"${h.text}" (${n} words)`);
  }
  req(slow.length <= Math.floor(h2.length / 4), `Sections must open with a direct 1–3 sentence answer (12–90 words) before any list, table or image. Fix: ${slow.join(', ')}`);

  // Evidence
  const links = [...body.matchAll(/\[[^\]]*\]\((https?:\/\/[^)\s]+|\/[^)\s]*)\)/g)].map((m) => m[1]);
  const ext = links.filter((l) => /^https?:/.test(l) && (!siteHost || !l.includes(siteHost)));
  const int = links.filter((l) => l.startsWith('/') || (siteHost && l.includes(siteHost)));
  req(new Set(ext.map((l) => new URL(l).hostname)).size >= 3, `Cites ${new Set(ext.map((l) => new URL(l).hostname)).size} outside sources; link at least 3, inline next to the claim they support.`);
  req(int.length >= 2, `Has ${int.length} internal links; add at least 2 to related pages on the site.`);
  const stats = [...text.matchAll(/\b\d+(?:\.\d+)?\s?(?:%|percent|x\b|million|billion)/gi)];
  if (stats.length) {
    const unsourced = lines.filter((l) => /\b\d+(?:\.\d+)?\s?(?:%|percent|million|billion)/i.test(l) && !/\]\(/.test(l) && !/^\|/.test(l.trim())).length;
    sug(unsourced <= stats.length / 2, `${unsourced} lines state a figure with no link on the same line. Every statistic needs its source beside it.`);
  }
  req(/^#{2,4}\s.*(risk|limitation|drawback|downside|when not|trade-?off|who (it|this) is(n't| not) for)/im.test(body), 'Add a "Risks, limitations, or when not to use" section. Honest limits are a trait of pages that get cited.');
  sug(/^\|.+\|\s*$/m.test(body), 'No table found. If the post compares options, put the comparison in a table.');
  req(!/lorem ipsum|\[citation needed\]|\bTODO\b|\bTKTK?\b|\[insert|\[NEEDS:|as an ai (language )?model|in today's (fast-paced|digital) (world|landscape)/i.test(body), 'Contains placeholder or boilerplate text.');

  // Patterns Google's spam policies name outright
  if (brand && /^(the\s+)?(\d+\s+)?(best|top)\b/i.test(fm.title || '')) {
    const firstPick = heads.find((h) => /^(#?\s*1[.):]|\d+\.\s)/.test(h.text) || h.level === 3) || h2[0];
    req(!(firstPick && firstPick.text.toLowerCase().includes(brand.toLowerCase())), `A "best/top" list that puts ${brand} first is self-promotional ranking. Write an honest comparison with your limits stated, or drop the list format.`);
  }
  const faqish = heads.filter((h) => isQ(h.text)).map((h) => {
    let j = h.i + 1, n = 0;
    while (j < lines.length && !/^#{1,6}\s/.test(lines[j])) n += words(plain(lines[j++])).length;
    return n;
  });
  req(faqish.filter((n) => n < 35).length <= 5, `${faqish.filter((n) => n < 35).length} question headings have under 35 words beneath them. That is FAQ padding; answer fewer questions properly.`);

  // Originality against sibling posts, and publishing pace
  const dir = path.dirname(file);
  const siblings = fs.readdirSync(dir).filter((f) => /\.mdx?$/.test(f) && path.join(dir, f) !== file);
  let worst = { f: null, s: 0 };
  const date = new Date(fm.date || fm.pubDate || fm.publishedAt || Date.now());
  let sameWeek = 1;
  for (const f of siblings) {
    const sib = parseMarkdown(fs.readFileSync(path.join(dir, f), 'utf8'));
    const s = similarity(text, plain(sib.body));
    if (s > worst.s) worst = { f, s };
    const d = new Date(sib.fm.date || sib.fm.pubDate || sib.fm.publishedAt || 0);
    if (Math.abs(d - date) < 7 * 864e5) sameWeek++;
  }
  req(worst.s <= 0.4, `${Math.round(worst.s * 100)}% identical to ${worst.f}. Posts that share more than 40% of their text are scaled-content spam; rewrite or merge.`);
  req(sameWeek <= maxPostsPerWeek, `${sameWeek} posts dated within the same 7 days; the limit is ${maxPostsPerWeek}. A sudden jump in publishing volume is a spam signal.`);

  return { file, words: wc, headings: heads.length, questionShare: +qShare.toFixed(2), sources: ext.length, errors: errors.filter(Boolean), warnings, pass: errors.filter(Boolean).length === 0 };
}

/** Posts whose date/updated is older than `days`: the refresh queue. */
export function staleContent(dir, days = 90) {
  if (!fs.existsSync(dir)) return [];
  const out = [];
  const walk = (d) => {
    for (const f of fs.readdirSync(d, { withFileTypes: true })) {
      const full = path.join(d, f.name);
      if (f.isDirectory()) walk(full);
      else if (/\.mdx?$/.test(f.name)) {
        const { fm } = parseMarkdown(fs.readFileSync(full, 'utf8'));
        const when = fm.updated || fm.lastmod || fm.dateModified || fm.date || fm.pubDate || fm.publishedAt;
        const age = when ? Math.floor((Date.now() - new Date(when)) / 864e5) : null;
        if (age !== null && age > days) out.push({ file: full, ageDays: age, title: fm.title || f.name });
      }
    }
  };
  walk(dir);
  return out.sort((a, b) => b.ageDays - a.ageDays);
}
