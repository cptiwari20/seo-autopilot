// `seo check`: read Search Console through a signed-in browser (no API key), then turn it into an ordered fix list.
// The CLI prints the addresses and read-only scripts; the agent runs them and saves the results; the CLI analyses them.
import fs from 'node:fs';
import { get, mapLimit, bareHost } from './util.js';
import { parsePage } from './page.js';

// ---------- scripts for the browser ----------
// Browser tools cut long strings and refuse text that looks like a query string, so results come back as an array
// of short chunks with ? = & ; swapped for look-alikes. `decode` below reverses that.
const HELP = `const S=ms=>new Promise(r=>setTimeout(r,ms));
const safe=s=>s.replace(/[?=&;]/g,c=>({'?':'‽','=':'≡','&':'⁊',';':'⁏'}[c]));
const pack=a=>{const o=[];let c='';for(const x of a.map(safe)){if(c&&c.length+x.length>850){o.push(c);c=''}c+=(c?'\\n':'')+x}if(c)o.push(c);return o};
const vis=()=>[...document.querySelectorAll('table')].filter(t=>t.offsetParent&&t.getClientRects().length);
const cell=c=>(c?.textContent||'').trim().replace(/(content_copy|Copy URL|open_in_new)[\\s\\S]*/,'').trim();
const until=async(f,n=40)=>{for(let i=0;i<n;i++){const x=f();if(x)return x;await S(250)}return null};
const asked=decodeURIComponent(new URL(location.href).searchParams.get('resource_id')||'');`;

export const SCRIPTS = {
  properties: `${HELP}
const box=[...document.querySelectorAll('input[role=combobox]')].find(e=>e.offsetParent&&/\\.[a-z]{2,}/i.test(e.value));
box?.focus();box?.click();await S(1500);
const o=[...new Set([...document.querySelectorAll('[role=option]')].map(e=>e.textContent.trim()).filter(t=>/\\.[a-z]{2,}/i.test(t)).map(t=>/^https?:/.test(t)?t:'sc-domain:'+(t.match(/^[a-z0-9.-]+\\.[a-z-]+?(?=[A-Z]|$)/)||[t])[0]))];
document.body.click();pack(o);`,
  table: `${HELP}
const t=await until(()=>vis().filter(t=>/Impressions/.test(t.rows[0]?.innerText||'')&&t.rows.length>1).sort((a,b)=>b.rows.length-a.rows.length)[0]);
t?pack(['#for '+asked,...[...t.rows].slice(1).map(r=>[...r.cells].slice(0,5).map(cell)).map(c=>[c[0].slice(0,300),...c.slice(1)]).sort((a,b)=>parseInt(b[2].replace(/,/g,''))-parseInt(a[2].replace(/,/g,''))).slice(0,150).map(c=>c.join('|'))]):['#for '+asked,'#empty'];`,
  indexing: `${HELP}
const main=()=>vis().find(t=>/Reason/.test(t.rows[0]?.innerText||''));
const out=['#for '+asked];await until(()=>/Not indexed/.test(document.body.innerText));
const num=re=>(document.body.innerText.match(re)||[])[1]||'';
out.push('#count '+num(/(?:^|\\n)Indexed\\s*\\n?\\s*([\\d.,]+[KM]?)/)+'|'+num(/Not indexed\\s*\\n?\\s*([\\d.,]+[KM]?)/));
const last=r=>cell(r.cells[r.cells.length-1]);
const names=await until(main,12)?[...main().rows].slice(1).filter(r=>parseInt(last(r).replace(/,/g,''))>0).map(r=>cell(r.cells[0])):[];
for(const n of names){const row=[...main().rows].find(r=>cell(r.cells[0])===n);out.push('#reason '+n+'|'+last(row));row.click();
const t=await until(()=>vis().find(t=>/URL/.test(t.rows[0]?.innerText||'')&&!/Reason/.test(t.rows[0].innerText)),24);
if(t)for(const r of [...t.rows].slice(1))out.push(cell(r.cells[0]));else out.push('#unread');
history.back();if(!await until(main)){out.push('#stopped');break}await S(400)}
pack(out);`,
  sitemaps: `${HELP}
const t=await until(()=>vis().find(t=>/Sitemap/.test(t.rows[0]?.innerText||'')&&/Status/.test(t.rows[0].innerText)),16);
pack(['#for '+asked,...(t?[...t.rows].slice(1).map(r=>[...r.cells].map(cell).filter(Boolean).join('|')):['#empty'])]);`,
  overview: `${HELP}
await until(()=>/Core Web Vitals|Experience|Enhancements/.test(document.body.innerText));
const x=document.body.innerText,i=x.lastIndexOf('Core Web Vitals');
pack(['#for '+asked,...(i<0?[]:x.slice(i).split(/[\\n\\t]+/).map(s=>s.trim()).filter(Boolean).slice(0,40))]);`,
};

const BASE = 'https://search.google.com/search-console';
export const toProperty = (s) => (/^(sc-domain:|https?:\/\/)/.test(s) ? s : `sc-domain:${bareHost(s)}`);

/** What to open for one property, and which script reads it. */
export function steps(property, months = 16) {
  const id = encodeURIComponent(toProperty(property));
  const perf = (b) => `${BASE}/performance/search-analytics?resource_id=${id}&num_of_months=${months}&breakdown=${b}&metrics=CLICKS%2CIMPRESSIONS%2CCTR%2CPOSITION&hl=en`;
  return [
    { key: 'queries', script: 'table', url: perf('query') },
    { key: 'pages', script: 'table', url: perf('page') },
    { key: 'indexing', script: 'indexing', url: `${BASE}/index?resource_id=${id}&hl=en` },
    { key: 'sitemaps', script: 'sitemaps', url: `${BASE}/sitemaps?resource_id=${id}&hl=en` },
    { key: 'overview', script: 'overview', url: `${BASE}?resource_id=${id}&hl=en` },
  ];
}

export function guide(properties) {
  const l = [
    '# Read Search Console in the browser', '',
    'Use a browser where the user is signed in to Search Console. Never sign in for them. These scripts only read; do not press Submit, Validate fix or Request indexing.', '',
    'For each address: open it, wait about 4 seconds, run the named script, and save the array it returns, unchanged, under the key shown. The first line, `#for`, must name the property you asked for.', '',
  ];
  if (!properties.length) return [...l, `Open ${BASE}?hl=en and run this to list the properties. Then run \`seo check <domain> ...\`.`, '', '```js', SCRIPTS.properties, '```', ''].join('\n');
  for (const p of properties) {
    l.push(`## ${toProperty(p)}`, '', `Save as \`<out>/gsc/${fileName(p)}\`: \`{"property": "${toProperty(p)}", "queries": [...], "pages": [...], "indexing": [...], "sitemaps": [...], "overview": [...]}\``, '');
    for (const s of steps(p)) l.push(`- **${s.key}** (script \`${s.script}\`): ${s.url}`);
    l.push('');
  }
  l.push('Then run `seo check --read`.', '', '# Scripts', '');
  for (const k of ['table', 'indexing', 'sitemaps', 'overview']) l.push(`## ${k}`, '', '```js', SCRIPTS[k], '```', '');
  return l.join('\n');
}
export const fileName = (p) => `${toProperty(p).replace(/^sc-domain:|^https?:\/\//, '').replace(/[^a-z0-9.-]+/gi, '_').replace(/_$/, '')}.json`;

// ---------- parsing ----------
const UNSAFE = { '‽': '?', '≡': '=', '⁊': '&', '⁏': ';' };
export const decode = (chunks) => [].concat(chunks || []).join('\n').replace(/[‽≡⁊⁏]/g, (c) => UNSAFE[c]).split('\n').map((s) => s.trim()).filter(Boolean);
const num = (s) => {
  const n = parseFloat(String(s).replace(/,/g, ''));
  return Number.isFinite(n) ? n * (/K$/i.test(s) ? 1e3 : /M$/i.test(s) ? 1e6 : 1) : 0;
};

/** Read one saved file. Throws when a report belongs to another property, which happens if a page had not finished loading. */
export function parseCapture(raw) {
  const property = toProperty(raw.property || '');
  const missing = [];
  const read = (key) => {
    if (!raw[key]?.length) missing.push(key);
    const ls = decode(raw[key]);
    const tag = ls.find((l) => l.startsWith('#for '))?.slice(5);
    if (tag && tag !== property) throw new Error(`"${key}" was read from ${tag}, not ${property}. Open the address again and wait for it to load.`);
    return ls.filter((l) => !l.startsWith('#for ') && l !== '#empty');
  };
  const table = (key, name) => read(key).map((l) => {
    const c = l.split('|');
    if (c.length < 5) return null;
    const [clicks, impressions, ctr, position] = c.slice(-4);
    return { [name]: c.slice(0, -4).join('|'), clicks: num(clicks), impressions: num(impressions), ctr: num(ctr) / 100, position: num(position) };
  }).filter(Boolean).sort((a, b) => b.impressions - a.impressions);

  const reasons = [];
  let indexed = null, notIndexed = null, stopped = false;
  for (const l of read('indexing')) {
    if (l.startsWith('#count ')) [indexed, notIndexed] = l.slice(7).split('|').map((x) => (x ? num(x) : null));
    else if (l.startsWith('#reason ')) {
      const [name, n] = l.slice(8).split('|');
      reasons.push({ name, count: num(n), urls: [] });
    } else if (l === '#stopped') stopped = true;
    else if (/^https?:/.test(l)) reasons.at(-1)?.urls.push(l);
  }
  return { property, queries: table('queries', 'query'), pages: table('pages', 'page'), indexed, notIndexed, reasons, stopped, sitemaps: read('sitemaps').map((l) => l.split('|')), overview: read('overview'), missingReports: missing };
}

// ---------- why a page is not indexed, and what to do ----------
const NOTES = [
  [/noindex/i, 'noindex', 'Expected for private pages. For a page that should rank, remove the tag or header.'],
  [/robots\.txt/i, 'robots', 'Expected for private areas. If the page should rank, allow it in robots.txt.'],
  [/redirect error/i, 'redirect-error', 'A redirect loop or a chain that is too long. Point it straight at the final address.'],
  [/redirect/i, 'redirect', 'Normal for old addresses. A fault only if your sitemap, canonicals or menus use them.'],
  [/soft 404/i, 'soft-404', 'The page answers 200 with nothing useful, or redirects to an unrelated page. Return 404, or redirect to the closest match.'],
  [/not found|404/i, '404', 'Fine if the page is gone for good. Redirect it if a close replacement exists, and remove links to it.'],
  [/server error|5xx/i, '5xx', 'The server failed. Fix this first.'],
  [/40[13]|4xx|unauthori|forbidden/i, '4xx', 'Blocked to Google. Check the login wall or firewall rule if the page should be public.'],
  [/duplicate|canonical/i, 'canonical', 'Google sees another address as the main one. Check that the canonical is absolute, answers 200 and is the address you serve.'],
  [/discovered/i, 'discovered', 'Google knows the address but has not fetched it. Usually too few internal links, a slow or young site, or many similar pages.'],
  [/crawled/i, 'crawled', 'Google read it and left it out. Usually thin, near-duplicate, or not better than what already ranks.'],
];
export const reasonInfo = (name) => {
  const m = NOTES.find(([re]) => re.test(name));
  return m ? { id: m[1], note: m[2] } : { id: 'other', note: 'Open the reason in Search Console and read an example.' };
};

const same = (a, b) => a.replace(/\/$/, '') === b.replace(/\/$/, '');
/** Look at a not-indexed address as it is today, because Search Console can be weeks behind. */
export function diagnose(reason, url, r) {
  const { id } = reasonInfo(reason);
  if (r.error) return { action: 'fix', why: `does not load (${r.error})` };
  if (r.status >= 500) return { action: 'fix', why: `answers ${r.status}` };
  if (r.status === 404 || r.status === 410) return { action: 'leave', why: `answers ${r.status}: fine if gone for good, else redirect it` };
  if (r.status >= 400) return { action: 'decide', why: `answers ${r.status}: should this page be public?` };
  if (r.chain?.length) {
    const to = new URL(r.finalUrl), from = new URL(url);
    if (!to.hostname.endsWith(bareHost(from.hostname)) && !from.hostname.endsWith(bareHost(to.hostname))) return { action: 'decide', why: `forwards to another site, ${to.hostname}: check that this is intended (DNS or domain forwarding, not code)` };
    if (r.chain.length > 1) return { action: 'fix', why: `${r.chain.length} redirects in a row, ending at ${r.finalUrl}` };
    if (/\/(log-?in|sign-?in|auth)(\/|$)/.test(to.pathname) && !/\/(log-?in|sign-?in|auth)(\/|$)/.test(from.pathname)) return { action: 'decide', why: 'redirects to the login page: if the address does not exist it should be a 404' };
    if (to.pathname === '/' && from.pathname !== '/' && bareHost(to.hostname) === bareHost(from.hostname)) return { action: 'decide', why: 'redirects to the homepage, which Google may treat as a soft 404: use the closest matching page' };
    return { action: 'leave', why: `redirects to ${r.finalUrl}` };
  }
  if (!/html/.test(r.headers?.['content-type'] || 'html')) return { action: 'leave', why: `is a file (${r.headers['content-type'].split(';')[0]})` };
  const p = parsePage(r.body || '', r.finalUrl);
  const canonical = p.canonical;
  if (p.noindex || /noindex/i.test(`${r.headers?.['x-robots-tag'] || ''}`)) return { action: 'decide', why: 'has noindex: right for a private page, wrong for one that should rank' };
  if (canonical && !same(canonical, r.finalUrl)) return { action: 'decide', why: `its canonical is ${canonical}` };
  if (id === 'crawled') return { action: 'improve', why: `is live with ${p.wordCount} words: make it more useful, merge it, or drop it` };
  if (id === 'discovered') return { action: 'link', why: 'is live and indexable: link to it from pages that are already indexed' };
  return { action: 'recheck', why: 'is live and indexable now: Search Console may be out of date' };
}

// ---------- queries no page answers ----------
const STOP = new Set('a an the of for to in on and or is are do does how what why when which who where can should with your you my i me near best top vs by from at it be'.split(' '));
const stem = (w) => w.replace(/(ies)$/, 'y').replace(/(sses|shes|ches|xes)$/, (m) => m.slice(0, -2)).replace(/([^s])s$/, '$1');
const terms = (t) => [...new Set((t.toLowerCase().match(/[\p{L}\p{N}]+/gu) || []).filter((w) => !STOP.has(w)).map(stem))];

/** Group queries that share most of their words, so one page answers one group. */
export function groupQueries(queries) {
  const groups = [];
  for (const q of queries) {
    const t = terms(q.query);
    if (!t.length) continue;
    const g = groups.find((g) => {
      const n = t.filter((w) => g.terms.includes(w)).length;
      return n >= 2 ? n / Math.min(t.length, g.terms.length) >= 0.75 : t.length === 1 && g.terms.length === 1 && n === 1;
    });
    if (g) {
      g.queries.push(q);
      g.impressions += q.impressions;
      g.clicks += q.clicks;
    } else groups.push({ terms: t, queries: [q], impressions: q.impressions, clicks: q.clicks });
  }
  return groups.sort((a, b) => b.impressions - a.impressions);
}

/** `pages` is [{url, text}] where text is the title and headings, or just the address when that is all we have. */
export function coverage(queries, pages, { brand = [], min = 5 } = {}) {
  const names = brand.filter(Boolean).map((b) => b.toLowerCase().replace(/[^\p{L}\p{N}]/gu, ''));
  const isBrand = (q) => names.some((n) => n.length > 2 && q.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '').includes(n));
  const index = pages.map((p) => ({ url: p.url, set: new Set(terms(`${p.text || ''} ${decodeURIComponent(new URL(p.url).pathname).replace(/[-_/]/g, ' ')}`)) }));
  const missing = [], weak = [];
  for (const g of groupQueries(queries.filter((q) => !isBrand(q.query)))) {
    if (g.impressions < min) continue;
    const lead = g.queries[0], t = terms(lead.query);
    let best = { score: 0 };
    for (const p of index) {
      const score = t.filter((w) => p.set.has(w)).length / t.length;
      if (score > best.score) best = { score, url: p.url };
    }
    const position = g.queries.reduce((n, q) => n + q.position * q.impressions, 0) / (g.impressions || 1);
    const row = { query: lead.query, variants: g.queries.slice(1, 6).map((q) => q.query), impressions: g.impressions, clicks: g.clicks, position: +position.toFixed(1), page: best.url || '', match: +best.score.toFixed(2) };
    if (best.score < 0.7) missing.push(row);
    else if (position > 4 || g.clicks / g.impressions < 0.02) weak.push(row);
  }
  return { missing: missing.slice(0, 30), weak: weak.slice(0, 30) };
}

/** The Core Web Vitals card comes first in the saved overview; the HTTPS card follows it. */
export const noVitals = (overview) => {
  const end = overview.findIndex((l) => /^HTTPS$/.test(l));
  return overview.slice(0, end < 0 ? overview.length : end).some((l) => /^no data$|not enough/i.test(l));
};

export async function check(capture, { sitemapUrls = [], brand = [], limit = 120, log = () => {} } = {}) {
  const c = parseCapture(capture);
  if (!c.property.includes('.')) throw new Error('The saved file has no "property".');
  const root = bareHost(c.property.replace(/^sc-domain:|^https?:\/\//, '').replace(/\/.*/, ''));
  const mine = (u) => {
    try {
      const h = bareHost(new URL(u).hostname);
      return h === root || h.endsWith('.' + root);
    } catch {
      return false;
    }
  };
  const all = c.reasons.flatMap((r) => r.urls.filter(mine).map((url) => ({ reason: r.name, url })));
  const todo = all.slice(0, limit);
  if (todo.length) log(`Opening ${todo.length} pages that are not indexed`);
  const urls = await mapLimit(todo, 6, async (x) => ({ ...x, ...diagnose(x.reason, x.url, await get(x.url)) }));

  const own = [...new Set([...sitemapUrls, ...c.pages.map((p) => p.page)])].filter(mine).slice(0, 300);
  if (own.length) log(`Reading ${own.length} pages to see which searches they answer`);
  const pages = (await mapLimit(own, 6, async (url) => {
    const r = await get(url);
    if (r.status !== 200) return null;
    const p = parsePage(r.body, r.finalUrl);
    return { url: r.finalUrl, text: `${p.title} ${p.headings.map((h) => h.text).join(' ')}` };
  })).filter(Boolean);
  return { property: c.property, indexed: c.indexed, notIndexed: c.notIndexed, stopped: c.stopped, missingReports: c.missingReports, sitemaps: c.sitemaps, noFieldVitals: noVitals(c.overview), notChecked: all.length - todo.length, reasons: c.reasons.map((r) => ({ name: r.name, count: r.count, listed: r.urls.length, ...reasonInfo(r.name) })), urls, pagesRead: pages.length, ...coverage(c.queries, pages, { brand: [root.split('.')[0], ...brand] }) };
}

// ---------- output ----------
const cell = (s) => String(s).replace(/\|/g, '\\|');
const ACTIONS = [
  ['fix', 'Fix in the code'], ['link', 'Add internal links'], ['improve', 'Improve, merge or drop'],
  ['decide', 'Decide what this page is for'], ['recheck', 'Looks fine now'], ['leave', 'Nothing to do'],
];
export function checkMarkdown(r) {
  const l = [`# Search Console check: ${r.property}`, '', `${r.indexed ?? '?'} pages indexed, ${r.notIndexed ?? '?'} not.`, ''];
  if (r.missingReports.length || r.stopped || r.notChecked) {
    l.push('## Incomplete', '');
    if (r.missingReports.length) l.push(`- Not read: ${r.missingReports.join(', ')}.`);
    if (r.stopped) l.push('- The indexing report stopped part-way. Run that script again.');
    if (r.notChecked) l.push(`- ${r.notChecked} more pages were listed but not opened.`);
    l.push('');
  }
  l.push('## Pages that are not indexed', '');
  if (r.reasons.length) {
    l.push('| Reason | Pages | What it means |', '|---|---|---|');
    for (const x of r.reasons) l.push(`| ${cell(x.name)} | ${x.count} | ${x.note} |`);
    l.push('');
  } else l.push('None reported.', '');
  for (const [a, title] of ACTIONS) {
    const us = r.urls.filter((u) => u.action === a);
    if (!us.length) continue;
    l.push(`### ${title} (${us.length})`, '');
    for (const u of us.slice(0, 40)) l.push(`- [${a === 'leave' ? 'x' : ' '}] ${u.url} ${u.why}`);
    if (us.length > 40) l.push(`- and ${us.length - 40} more in the JSON file`);
    l.push('');
  }
  const table = (rows, page) => {
    l.push(`| Search | Impressions | Clicks | Position | ${page} |`, '|---|---|---|---|---|');
    for (const q of rows) l.push(`| ${cell(q.query)}${q.variants.length ? ` (also: ${cell(q.variants.join('; '))})` : ''} | ${q.impressions} | ${q.clicks} | ${q.position} | ${q.page || 'none'} |`);
    l.push('');
  };
  l.push('## Searches no page answers', '');
  if (r.missing.length) {
    l.push('Matched on words in titles, headings and addresses, so check each one by reading the closest page. Improve that page when it covers the topic. Write a new one only when nothing does, and only if the site can answer it honestly.', '');
    table(r.missing, 'Closest page');
  } else l.push('None with enough impressions to act on.', '');
  if (r.weak.length) {
    l.push('## Searches where a page exists but ranks or gets clicked poorly', '');
    table(r.weak, 'Page');
  }
  l.push('## Sitemaps', '', ...(r.sitemaps.length ? r.sitemaps.map((s) => `- ${s.join(' · ')}`) : ['- None submitted. The site owner should submit one.']), '');
  l.push('## Speed', '', r.noFieldVitals ? 'Search Console reports no or not enough real-user data for this site. Use a lab test (`seo audit`, or Lighthouse on a local build) and call its numbers lab numbers.' : 'See `overview` in the saved file for Core Web Vitals, and `seo audit` for lab scores.', '');
  return l.join('\n');
}

export function readCaptures(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => ({ file: f, raw: JSON.parse(fs.readFileSync(`${dir}/${f}`, 'utf8')) }));
}
