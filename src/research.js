// Authority signals, keyword ideas and competitor comparison, all from free public sources.
import { get, getJson, trancoRank, mapLimit, bareHost, normalizeSite, parseRobots, loadSitemaps, words } from './util.js';
import { parsePage } from './page.js';

// ---------- authority ----------
// "Domain Authority" (Moz), "Domain Rating" (Ahrefs) and "Authority Score" (Semrush) are private vendor scores.
// Google uses none of them. We report the free signals that exist and never invent a 0-100 number.
export async function authority(domain, { oprKey = process.env.OPR_API_KEY, brand } = {}) {
  const host = bareHost(domain.replace(/^https?:\/\//, '').split('/')[0]);
  const [rank, rdap, opr, wiki] = await Promise.all([
    trancoRank(host),
    getJson(`https://rdap.org/domain/${host}`, { timeout: 12000 }),
    oprKey ? getJson(`https://openpagerank.com/api/v1.0/getPageRank?domains%5B0%5D=${host}`, { headers: { 'API-OPR': oprKey }, timeout: 12000 }) : null,
    getJson(`https://www.wikidata.org/w/api.php?action=wbsearchentities&format=json&language=en&limit=3&search=${encodeURIComponent(brand || host.split('.')[0])}`, { timeout: 12000 }),
  ]);
  const out = { domain: host, signals: [], notes: [] };
  out.trancoRank = rank ?? null;
  out.rankChecked = rank !== undefined;
  out.signals.push({ name: 'Tranco popularity rank', value: rank ? `#${rank.toLocaleString('en-US')}`  : rank === undefined ? 'could not be checked (Tranco did not answer)' : 'not ranked', hint: 'Research-grade ranking of the most visited domains. Top 1M means real, sustained traffic.' });

  const reg = rdap.ok ? rdap.data.events?.find((e) => e.eventAction === 'registration')?.eventDate : null;
  if (reg) {
    const years = (Date.now() - new Date(reg)) / 3.156e10;
    out.domainAgeYears = +years.toFixed(1);
    out.signals.push({ name: 'Domain age', value: `${years.toFixed(1)} years (registered ${reg.slice(0, 10)})`, hint: 'Age is not a ranking factor by itself, but new domains have no link or click history yet.' });
  }
  if (opr?.ok) {
    const r = opr.data.response?.[0];
    if (r && r.status_code === 200) {
      out.openPageRank = r.page_rank_decimal;
      out.signals.push({ name: 'Open PageRank', value: `${r.page_rank_decimal} / 10`, hint: 'Link-graph score computed from Common Crawl. The closest free equivalent to DA/DR.' });
    }
  } else out.notes.push('Set OPR_API_KEY (free at openpagerank.com) to add a link-graph score out of 10.');
  const ents = wiki.ok ? (wiki.data.search || []).map((e) => ({ id: e.id, label: e.label, description: e.description || '' })) : [];
  out.wikidata = ents;
  out.signals.push({ name: 'Wikidata entity', value: ents.length ? ents.map((e) => `${e.label} (${e.id}${e.description ? ': ' + e.description : ''})`).join('; ') + ' — confirm one of these is you' : 'none found', hint: 'A Wikidata entry is one of the sources engines use to recognise a brand as an entity.' });
  out.notes.push('Backlink counts need a paid index (Ahrefs, Semrush, Moz) or Search Console → Links, which is free for your own site.');
  return out;
}

// ---------- keywords ----------
const BUCKETS = {
  explain: ['what is', 'how does', 'how to', 'why', 'guide', 'examples'],
  compare: ['vs', 'alternatives', 'compared to', 'or', 'like'],
  decide: ['best', 'top', 'review', 'pricing', 'cost', 'free', 'is it worth'],
  act: ['for', 'template', 'tool', 'software', 'near me', 'tutorial'],
};

async function suggest(q, { hl = 'en', gl = 'us' } = {}) {
  const r = await getJson(`https://suggestqueries.google.com/complete/search?client=firefox&hl=${hl}&gl=${gl}&q=${encodeURIComponent(q)}`, { timeout: 8000 });
  return r.ok && Array.isArray(r.data?.[1]) ? r.data[1] : [];
}

/** Expand seed phrases with Google Autocomplete and sort them by buyer intent. No search volumes (those need a paid API). */
export async function keywords(seeds, opts = {}) {
  const jobs = [];
  for (const seed of seeds) {
    jobs.push({ seed, bucket: null, q: seed });
    for (const [bucket, mods] of Object.entries(BUCKETS)) for (const m of mods) jobs.push({ seed, bucket, q: ['vs', 'alternatives', 'for', 'template', 'tool', 'software', 'pricing', 'cost', 'review', 'examples', 'guide', 'tutorial', 'near me', 'free', 'or', 'like', 'compared to'].includes(m) ? `${seed} ${m} ` : `${m} ${seed}` });
  }
  const res = await mapLimit(jobs, 4, async (j) => ({ ...j, out: await suggest(j.q, opts) }));
  const seen = new Map();
  for (const { seed, bucket, out } of res)
    for (const kw of out) {
      const k = kw.toLowerCase().trim();
      if (!k || seeds.includes(k)) continue;
      const b = bucket || classify(k);
      if (!seen.has(k)) seen.set(k, { keyword: k, seed, intent: b, question: /^(how|what|why|when|which|who|where|can|should|is|are|does|do)\b/.test(k), words: k.split(' ').length });
    }
  let list = [...seen.values()];
  const vol = await volumes(list, opts);
  if (vol.map) {
    for (const k of list) { const v = vol.map.get(k.keyword); if (v) Object.assign(k, v); }
    list = list.sort((a, b) => (b.volume ?? -1) - (a.volume ?? -1));
  }
  const by = (b) => list.filter((k) => k.intent === b);
  return { seeds, volumes: !!vol.map, volumeError: vol.error, total: list.length, explain: by('explain'), compare: by('compare'), decide: by('decide'), act: by('act'), competitorsMentioned: mentions(list, seeds) };
}
/** Monthly volumes from Keywords Everywhere. One credit per phrase, so at most 100 phrases per run. */
async function volumes(list, { keKey = process.env.KEYWORDS_EVERYWHERE_API_KEY, gl = 'us' } = {}) {
  if (!keKey || !list.length) return {};
  try {
    const res = await fetch('https://api.keywordseverywhere.com/v1/get_keyword_data', { method: 'POST', headers: { authorization: `Bearer ${keKey}`, accept: 'application/json', 'content-type': 'application/json' }, body: JSON.stringify({ kw: list.slice(0, 100).map((k) => k.keyword), country: gl, currency: 'usd', dataSource: 'cli' }), signal: AbortSignal.timeout(30000) });
    if (!res.ok) return { error: `Keywords Everywhere answered ${res.status}` };
    const { data = [] } = await res.json();
    return { map: new Map(data.map((d) => [d.keyword.toLowerCase(), { volume: d.vol, cpc: +d.cpc?.value || null, competition: d.competition }])) };
  } catch (e) {
    return { error: e.message };
  }
}
function classify(k) {
  if (/\b(vs|versus|alternative|compare|or)\b/.test(k)) return 'compare';
  if (/\b(best|top|review|pricing|price|cost|free|cheap|worth)\b/.test(k)) return 'decide';
  if (/^(how|what|why|when|who)\b|\b(meaning|definition|guide|example)\b/.test(k)) return 'explain';
  return 'act';
}
/** Names that show up after "vs" or before "alternatives" are the competitors searchers already compare. */
function mentions(list, seeds) {
  const count = new Map();
  for (const { keyword } of list) {
    const m = keyword.match(/\bvs\.?\s+([a-z0-9][a-z0-9 .-]{1,30})$/) || keyword.match(/^([a-z0-9][a-z0-9 .-]{1,30})\s+alternatives?\b/);
    const name = m?.[1]?.trim();
    if (name && !seeds.some((s) => s.includes(name) || name.includes(s))) count.set(name, (count.get(name) || 0) + 1);
  }
  return [...count.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([name, n]) => ({ name, mentions: n }));
}

// ---------- competitor comparison ----------
const STOP = new Set('a an the and or of for to in on with by from at is are how what why your you our vs best top new blog post page guide www com html index category tag end net app web tech data meets'.split(' '));
const slugTokens = (url) => words(decodeURIComponent(new URL(url).pathname).toLowerCase().replace(/[-_/.]/g, ' ')).filter((w) => w.length > 2 && !STOP.has(w) && !/^\d+$/.test(w));

/** Biggest URL folders in a sitemap: shows which page templates a site scales (e.g. /hire/ × 300). */
function sections(urls) {
  const m = new Map();
  for (const u of urls) {
    const seg = new URL(u).pathname.split('/').filter(Boolean);
    if (seg.length < 2) continue;
    const e = m.get(seg[0]) || { section: '/' + seg[0] + '/', pages: 0, example: u };
    e.pages++;
    m.set(seg[0], e);
  }
  return [...m.values()].sort((a, b) => b.pages - a.pages).slice(0, 8);
}

async function profile(site) {
  const start = normalizeSite(site);
  const home = await get(start);
  if (home.status !== 200) return { site: start, error: home.error || `HTTP ${home.status}` };
  const origin = new URL(home.finalUrl).origin;
  const p = parsePage(home.body, home.finalUrl);
  const rb = await get(origin + '/robots.txt');
  const robots = rb.status === 200 && !/<html/i.test(rb.body) ? parseRobots(rb.body) : null;
  const sm = await loadSitemaps(robots?.sitemaps.length ? robots.sitemaps : [origin + '/sitemap.xml'], 3000);
  const auth = await authority(origin);
  const contentUrls = sm.urls.filter((u) => /\/(blog|guides?|resources?|learn|articles?|posts?|docs|compare|vs|alternatives?|templates?|tools?|glossary)\//i.test(u));
  return {
    site: origin, host: bareHost(new URL(origin).hostname), title: p.title, description: p.description,
    homeWords: p.wordCount, schemaTypes: p.schemaTypes, sameAs: p.org?.sameAs.length || 0, responseMs: home.ms,
    sitemapUrls: sm.urls.length, contentUrls: contentUrls.length,
    trancoRank: auth.trancoRank, openPageRank: auth.openPageRank ?? null, domainAgeYears: auth.domainAgeYears ?? null,
    jsOnly: p.spaShell, sections: sections(sm.urls), urls: sm.urls,
  };
}

export async function compare(mySite, competitors) {
  const [me, ...others] = await mapLimit([mySite, ...competitors], 3, profile);
  const mine = new Set((me.urls || []).flatMap(slugTokens));
  for (const w of words(`${me.title} ${me.description}`.toLowerCase())) mine.add(w);
  const gaps = [];
  for (const c of others) {
    if (c.error) continue;
    for (const u of c.urls) {
      const t = [...new Set(slugTokens(u))];
      if (t.length < 2 || new URL(u).pathname.split('/').filter(Boolean).length < 1) continue;
      const covered = t.filter((w) => mine.has(w)).length / t.length;
      if (covered < 0.5) gaps.push({ competitor: c.host, url: u, topic: t.join(' '), covered: +covered.toFixed(2) });
    }
  }
  // Topics several competitors cover and we do not are the strongest gaps.
  const termCount = new Map();
  for (const g of gaps) for (const w of new Set(g.topic.split(' '))) if (!mine.has(w)) termCount.set(w, (termCount.get(w) || new Set()).add(g.competitor));
  const sharedTerms = [...termCount.entries()].map(([term, s]) => ({ term, competitors: s.size, pages: gaps.filter((g) => g.topic.split(' ').includes(term)).length })).filter((t) => t.pages > 1 && t.competitors >= Math.min(2, others.filter((o) => !o.error).length)).sort((a, b) => b.competitors - a.competitors || b.pages - a.pages).slice(0, 40);
  const lite = ({ urls, ...r }) => r;
  return { generatedAt: new Date().toISOString(), me: lite(me), competitors: others.map(lite), gapTerms: sharedTerms, gapPages: gaps.slice(0, 200) };
}

// ---------- vetting a site before pitching or listing on it ----------
// The paid version of this compares Ahrefs DR, Moz DA, Semrush AS and traffic. The free version asks the same
// question with what is public: does the site have real visitors, and does it sell links?
/** Does this page sell links? On a sales page, a price next to "dofollow backlink" counts as well. */
export function sellsLinksText(html, salesPage = false) {
  const t = html.replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  if (/(buy|purchase|order)\s+(a\s+)?(guest post|backlinks?|link insertion)|sponsored posts? (available|accepted|pricing)|link insertion|write for us.{0,80}(\$|fee|price|paid)/i.test(t)) return true;
  return salesPage && /do-?follow\s+(seo\s+)?(back)?links?/i.test(t) && /[$€£]\s?\d/.test(t);
}

export async function vet(domain) {
  const a = await authority(domain);
  const home = await get(`https://${a.domain}/`, { timeout: 12000 });
  // Link sellers rarely say so on the homepage; the price list sits on one of these pages.
  const sales = await mapLimit(['/advertise', '/sponsor', '/write-for-us', '/pricing', '/submit'], 5, (p) => get(`https://${a.domain}${p}`, { timeout: 12000 }));
  const seller = [home, ...sales].find((r, i) => r.status === 200 && sellsLinksText(r.body, i > 0));
  const sellsLinks = !!seller;
  const busy = a.trancoRank && a.trancoRank <= 1e6; // Tranco also returns ranks far below the top million
  const flags = [];
  if (home.status !== 200) flags.push(`homepage returned ${home.status || home.error}`);
  if (sellsLinks) flags.push(`advertises paid links or guest posts (${seller.finalUrl})`);
  if (a.openPageRank >= 4 && a.rankChecked && !busy) flags.push('strong link score but no measurable traffic: the classic sign of inflated authority');
  if (a.domainAgeYears !== undefined && a.domainAgeYears < 0.5) flags.push('domain is under six months old');
  const verdict = sellsLinks || (a.openPageRank >= 4 && a.rankChecked && !busy) ? 'avoid' : busy ? 'ok' : 'unproven';
  return { domain: a.domain, verdict, trancoRank: a.trancoRank, rankChecked: a.rankChecked, openPageRank: a.openPageRank ?? null, domainAgeYears: a.domainAgeYears ?? null, flags };
}
