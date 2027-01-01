// Read how one rival wins search visits: which kinds of page they publish, how those pages are built,
// what they offer AI assistants, and which of it your own site lacks. Public pages only, a small sample.
import { get, mapLimit, bareHost, normalizeSite, parseRobots, loadSitemaps, robotsAllowed, words } from './util.js';
import { parsePage } from './page.js';

/** Kinds of page, most telling first. The first rule that matches a path wins. */
const KINDS = [
  ['localised', 'Translated pages', /^\/(?:de|es|fr|pt|pt-br|it|nl|pl|tr|ja|ko|zh|hi|id|ru|sv)(?:\/|$)/],
  ['comparison', 'Comparisons, alternatives and rival pricing', /(?:^|[/-])(?:vs|versus|alternatives?|compare|competitors?)(?:[/-]|$)|(?:blog|posts?|articles?)\/[\w-]+-pricing$/],
  ['roundup', 'Best-of lists', /(?:^|[/-])(?:best|top-\d+)-[\w-]*(?:tools?|software|apps?|servers?|platforms?|generators?)/],
  ['proof', 'Customer stories', /case-stud|customer-stor|success-stor|\/customers\//],
  ['data', 'Original data', /benchmark|statistics|\/stats|state-of-|\breport\b|-index$/],
  ['template', 'Templates and examples', /templates?|-examples?(?:$|\/)|swipe-file/],
  ['tool', 'Free tools', /(?:^|\/)(?:free-)?tools?\/.|calculator|generator|checker|formatter|analy[sz]er|converter|validator|detector|counter|(?:^|[/-])(?:maker|builder|finder)(?:$|\/)/],
  ['docs', 'Help and documentation', /^\/(?:docs|help|support|walkthrough|changelog|guide-to-product|academy)(?:\/|$)/],
  ['article', 'Articles', /^\/(?:blog|resources|learn|guides?|articles?|posts?)\/./],
  ['company', 'Company and legal', /^\/(?:about|contact|privacy|terms|legal|careers|press|featured|cancellation|refund|security|blog|resources|tools|free-tools)?(?:\/)?$/],
];
export function pageKind(url) {
  const p = decodeURIComponent(new URL(url).pathname).toLowerCase().replace(/\/$/, '') || '/';
  return KINDS.find(([, , re]) => re.test(p))?.[0] || 'landing';
}
const LABEL = Object.fromEntries([...KINDS.map(([id, label]) => [id, label]), ['landing', 'Product and landing pages']]);

const GENERIC = new Set('free tool tools online best top blog the for and with your how what from page maker builder generator checker calculator formatter alternative alternatives pricing vs compare comparison guide'.split(' '));
const subject = (url) => words(decodeURIComponent(new URL(url).pathname).toLowerCase().replace(/[-_/.]/g, ' ')).filter((w) => w.length > 2 && !/^\d+$/.test(w));
const same = (a, b) => a === b || a + 's' === b || b + 's' === a;
/** True when one page of ours already deals with most of what this address is about. */
export function hasEquivalent(url, mine, common = new Set()) {
  const path = (u) => new URL(u).pathname.replace(/\/$/, '');
  if (mine.some((m) => path(m) === path(url))) return true;
  const t = subject(url).filter((w) => !GENERIC.has(w) && !common.has(w));
  if (!t.length) return false;
  return mine.some((m) => { const s = subject(m); return t.filter((w) => s.some((x) => same(x, w))).length / t.length > 0.5; });
}
/** Words on a large share of a site's pages ("linkedin" on a LinkedIn tool) say nothing about one page. */
function commonWords(urls) {
  const n = new Map();
  for (const u of urls) for (const w of new Set(subject(u))) n.set(w, (n.get(w) || 0) + 1);
  return new Set([...n].filter(([, c]) => urls.length >= 8 && c / urls.length > 0.3).map(([w]) => w));
}

/** Evenly spread over the kinds, so 55 articles do not crowd out 3 tools. */
export function sample(urls, size) {
  const groups = new Map();
  for (const u of urls) { const k = pageKind(u); if (k !== 'company') groups.set(k, [...(groups.get(k) || []), u]); }
  const out = [];
  for (let i = 0; out.length < size && [...groups.values()].some((g) => g[i]); i++) for (const g of groups.values()) if (g[i] && out.length < size) out.push(g[i]);
  return out;
}

async function readSite(site, size) {
  const home = await get(normalizeSite(site));
  if (home.status !== 200) throw new Error(`Could not load ${site} (${home.error || 'HTTP ' + home.status})`);
  const origin = new URL(home.finalUrl).origin;
  const rb = await get(origin + '/robots.txt');
  const robots = rb.status === 200 && !/<html/i.test(rb.body) ? parseRobots(rb.body) : null;
  const sm = await loadSitemaps(robots?.sitemaps.length ? robots.sitemaps : [origin + '/sitemap.xml'], 3000);
  const host = bareHost(new URL(origin).hostname);
  let urls = sm.urls.filter((u) => { try { return bareHost(new URL(u).hostname) === host; } catch { return false; } });
  const fromSitemap = urls.length > 0;
  const first = parsePage(home.body, home.finalUrl);
  if (!fromSitemap) urls = [...new Set(first.links.map((l) => l.url).filter((u) => bareHost(new URL(u).hostname) === host))];
  const allowed = urls.filter((u) => robotsAllowed(robots, 'seo-autopilot', new URL(u).pathname));
  const picked = sample(allowed, size);
  const pages = (await mapLimit(picked, 3, async (url) => {
    const r = await get(url);
    if (r.status !== 200) return null;
    const p = parsePage(r.body, r.finalUrl);
    return { url, kind: pageKind(url), title: p.title, words: p.wordCount, schema: p.schemaTypes, questions: p.questionHeadings, table: p.hasTable, internalLinks: new Set(p.links.filter((l) => bareHost(new URL(l.url).hostname) === host).map((l) => l.url)).size };
  })).filter(Boolean);
  const text = (r, re) => r.status === 200 && !/<html/i.test(r.body) && re.test(r.body);
  const article = allowed.find((u) => pageKind(u) === 'article') || allowed.find((u) => /\/blog\/./.test(u));
  const [llms, md] = await Promise.all([get(origin + '/llms.txt'), article ? get(article.replace(/\/$/, '') + '.md') : { status: 0, body: '' }]);
  const dates = urls.map((u) => sm.lastmod[u]).filter(Boolean);
  const kinds = {};
  for (const u of urls) (kinds[pageKind(u)] ||= []).push(u);
  return {
    host, origin, urls, kinds, pages, fromSitemap,
    llmsTxt: text(llms, /^#\s/m), markdownArticles: text(md, /^#{1,2}\s/m),
    // One date on every address is the build time, not a real change. Google learns to ignore it.
    stampedDates: dates.length > 9 && new Set(dates.map((d) => d.slice(0, 16))).size === 1,
  };
}

const WHY = {
  tool: 'A tool gives the visitor something an AI answer cannot, and earns links. Build it only if you can make a good one.',
  comparison: 'People who search these are choosing what to buy. Check every price and feature at the source, and date it.',
  data: 'Figures nobody else has are what other sites cite. Publish only numbers you really hold, with the method.',
  proof: 'Real customers, with their permission. Never invented.',
  localised: 'Worth it after a page already does well in English. Needs a fluent reader and hreflang.',
  roundup: 'Say openly which entry is yours, and use the others before you judge them.',
  template: 'Works when each one can be used as it is.',
  article: 'Only where you know something first-hand.',
  landing: 'One page for each thing a buyer searches for.',
  docs: 'Helps people who are already deciding, and AI assistants.',
};

/** @returns what the rival does, and the moves your site has no answer to. */
export async function teardown(mySite, rival, { pages = 14 } = {}) {
  const [me, them] = await Promise.all([readSite(mySite, 0), readSite(rival, pages)]);
  const common = commonWords(them.urls);
  const brand = new Set(words(them.host.replace(/\./g, ' ')));
  const rows = Object.keys(LABEL).filter((k) => k !== 'company' && (them.kinds[k] || me.kinds[k])).map((kind) => {
    const theirs = them.kinds[kind] || [];
    const missing = theirs.filter((u) => subject(u).some((w) => !brand.has(w)) && !hasEquivalent(u, me.urls, common));
    const read = them.pages.filter((p) => p.kind === kind);
    return {
      kind, label: LABEL[kind], theirs: theirs.length, mine: (me.kinds[kind] || []).length, missing,
      words: read.length ? Math.round(read.reduce((n, p) => n + p.words, 0) / read.length) : null,
      schema: [...new Set(read.flatMap((p) => p.schema))].filter((t) => !/^(WebSite|WebPage|ImageObject|Organization|Person|Question|Answer|Offer|ContactPoint)$/.test(t)).slice(0, 5),
    };
  });
  const site = ({ urls, kinds, pages: _, ...rest }) => ({ ...rest, total: urls.length });
  return { generatedAt: new Date().toISOString(), me: site(me), rival: site(them), kinds: rows, pages: them.pages };
}

const yes = (b) => (b ? 'yes' : 'no');
export function teardownMarkdown(t) {
  const order = ['tool', 'comparison', 'data', 'landing', 'template', 'roundup', 'proof', 'article', 'localised', 'docs'];
  const gaps = t.kinds.filter((k) => k.missing.length).sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));
  const noMap = [t.me, t.rival].filter((s) => !s.fromSitemap).map((s) => `\n${s.host} has no readable sitemap, so only pages linked from its homepage are counted.\n`).join('');
  return `# How ${t.rival.host} gets found

Read ${t.generatedAt.slice(0, 10)} from public pages. It shows what they publish, **not** what works for them: nothing here measures their traffic.
${noMap}
## What they publish

| Kind of page | ${t.rival.host} | ${t.me.host} | Average words | Schema they use |
|---|---|---|---|---|
${t.kinds.map((k) => `| ${k.label} | ${k.theirs} | ${k.mine} | ${k.words ?? '–'} | ${k.schema.join(', ') || '–'} |`).join('\n')}
| **All pages** | ${t.rival.total} | ${t.me.total} | | |

## For AI assistants

| | ${t.rival.host} | ${t.me.host} |
|---|---|---|
| /llms.txt | ${yes(t.rival.llmsTxt)} | ${yes(t.me.llmsTxt)} |
| Articles as markdown (.md) | ${yes(t.rival.markdownArticles)} | ${yes(t.me.markdownArticles)} |

Cheap to add, but Google Search does not need either.
${t.rival.stampedDates ? `\n**Do not copy:** every page in their sitemap carries the same date, which is the build time. Give a date only to pages that really changed.\n` : ''}${t.me.stampedDates ? '\n**Fix on your site:** every page in your sitemap carries the same date. Give a date only to pages that really changed.\n' : ''}
## What they cover and you do not

Matched by the words in each address, so check before you build. Copy the idea, never the text, design, data or reviews. First confirm demand with \`seo keywords\`, and pick one.

${gaps.map((k) => `### ${k.label}\n\n${WHY[k.kind] || ''}\n\n${k.missing.slice(0, 15).map((u) => `- ${u}`).join('\n')}${k.missing.length > 15 ? `\n- and ${k.missing.length - 15} more` : ''}`).join('\n\n') || '_Nothing obvious._'}
`;
}
