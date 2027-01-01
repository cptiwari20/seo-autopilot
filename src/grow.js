// `seo grow`: track several sites towards a traffic goal, test every change, and learn which kinds of change work.
// Numbers come from Search Console in a signed-in browser (no API key), like `seo check`.
import fs from 'node:fs';
import path from 'node:path';
import { decode, fileName, toProperty } from './check.js';

const DAY = 864e5;
const LAG = 3; // Search Console data settles after about three days.
export const addDays = (d, n) => new Date(Date.parse(d) + n * DAY).toISOString().slice(0, 10);
const isoDay = (t = Date.now()) => new Date(t).toISOString().slice(0, 10);
const BASE = 'https://search.google.com/search-console/performance/search-analytics';
const METRICS = 'metrics=CLICKS%2CIMPRESSIONS%2CCTR%2CPOSITION&hl=en';
export const TYPES = ['title', 'content', 'new-page', 'links', 'technical', 'speed'];
const WINDOWS = [14, 28];

// ---------- capture ----------
// One script for every address. Days come back as clicks/impressions/position, newest first, one entry per calendar day.
export const SCRIPT = `const S=ms=>new Promise(r=>setTimeout(r,ms));
const q=new URL(location.href).searchParams,by=/\\/ai$/.test(location.pathname)?'ai':q.get('breakdown');
const g=()=>[...document.querySelectorAll('table')].filter(t=>t.offsetParent&&/Impressions/.test(t.rows[0]?.innerText||'')&&t.rows.length>1&&(by!=='date'||/^\\s*Day/.test(t.rows[0].innerText))).sort((a,b)=>b.rows.length-a.rows.length)[0];
for(let i=0;i<40&&!g();i++)await S(250);
const rows=g()?[...g().rows].slice(1).map(r=>[...r.cells].map(c=>c.textContent.trim().replace(/(content_copy|Copy URL|open_in_new)[\\s\\S]*/,'').trim())):[];
const n=x=>(x||'0').replace(/,/g,''),safe=s=>s.replace(/[?=&;]/g,c=>({'?':'‽','=':'≡','&':'⁊',';':'⁏'}[c]));
let out=['#for '+q.get('resource_id')+' '+by];
if(by==='date'){const m={},d=rows.map(c=>{const k=Math.round(Date.parse(c[0]+' UTC')/864e5);m[k]=[c[1],c[2],c[4]].map(n).join('/');return k}).sort((a,b)=>b-a);
if(d.length){out.push('#end '+new Date(d[0]*864e5).toISOString().slice(0,10));for(let k=d[0];k>=d[d.length-1];k--)out.push(m[k]||'0/0/0')}}
else out.push(...rows.sort((a,b)=>n(b[2])-n(a[2])).slice(0,60).map(c=>c[0].slice(0,200)+'|'+[c[1],c[2],c[4]].map(n).join('/')));
if(!rows.length)out.push('#empty');
const o=[];let c='';for(const x of out.map(safe)){if(c&&c.length+x.length>850){o.push(c);c=''}c+=(c?'\\n':'')+x}o.push(c);o`;

const perf = (domain, extra) => `${BASE}?resource_id=${encodeURIComponent(toProperty(domain))}&${extra}&${METRICS}`;
export const urls = {
  days: (d, history) => perf(d, `${history ? 'num_of_days=28' : 'num_of_months=3'}&breakdown=date`),
  queries: (d) => perf(d, 'num_of_days=28&breakdown=query'),
  pages: (d) => perf(d, 'num_of_days=28&breakdown=page'),
  // Google's own report of how often a page appears inside its AI answers.
  ai: (d) => perf(d, 'num_of_days=28&breakdown=page').replace('/search-analytics?', '/search-analytics/ai?').replace(METRICS, 'hl=en'),
  test: (t, today) => perf(t.site, `start_date=${addDays(t.date, -28).replace(/-/g, '')}&end_date=${today.replace(/-/g, '')}&page=!${encodeURIComponent(t.url)}&breakdown=date`),
};

/** A test needs reading when a window has finished and has not been judged. */
export const due = (t, today) => !t.confounded && WINDOWS.some((w) => !t.results?.[w] && addDays(t.date, w + LAG) <= today);

export function guide({ sites, tests, data, today = isoDay(), full = true }) {
  const l = ['# Read the numbers', '', 'In a browser signed in to Search Console: open each address, wait for it to load, run the script below, and save the array it returns, unchanged. Read only: never sign in or press any button that changes something.', ''];
  for (const s of sites) {
    const d = s.domain;
    l.push(`## ${d}`, '', `Save as \`capture/${fileName(d)}\`: \`{"site": "${d}", "days": [...]${full ? ', "queries": [...], "pages": [...], "ai": [...]' : ''}, "tests": {"<id>": [...]}}\``, '', `- **days**: ${urls.days(d, Object.keys(data[d]?.days || {}).length > 0)}`);
    if (full) l.push(`- **queries**: ${urls.queries(d)}`, `- **pages**: ${urls.pages(d)}`, `- **ai**: ${urls.ai(d)}`);
    for (const t of tests.filter((t) => t.site === d && due(t, today))) l.push(`- **tests.${t.id}**: ${urls.test(t, today)}`);
    l.push('');
  }
  return [...l, 'Then run `seo grow --read`.', '', '## Script', '', '```js', SCRIPT, '```', ''].join('\n');
}

// ---------- reading ----------
export function parseDays(chunks, site) {
  const ls = tagged(chunks, site, 'date');
  const end = ls.find((l) => l.startsWith('#end '))?.slice(5);
  const out = {};
  if (end) ls.filter((l) => !l.startsWith('#')).forEach((l, i) => {
    const [c, im, p] = l.split('/').map((x) => parseFloat(x) || 0);
    out[addDays(end, -i)] = [c, im, p];
  });
  return out;
}
export function parseTable(chunks, site, by) {
  return tagged(chunks, site, by).filter((l) => !l.startsWith('#')).map((l) => {
    const i = l.lastIndexOf('|');
    const [clicks, impressions, position] = l.slice(i + 1).split('/').map((x) => parseFloat(x) || 0);
    return { name: l.slice(0, i), clicks, impressions, position };
  });
}
function tagged(chunks, site, by) {
  const ls = decode(chunks);
  const tag = ls.find((l) => l.startsWith('#for '));
  if (tag !== `#for ${toProperty(site)} ${by}`) throw new Error(`Expected ${toProperty(site)} by ${by}, got "${tag || 'nothing'}". Open the address again and wait for it to load.`);
  return ls;
}

export function sum(days, from, to) {
  let clicks = 0, impressions = 0, w = 0, n = 0;
  for (let d = from; d <= to; d = addDays(d, 1)) if (days[d]) {
    const [c, i, p] = days[d];
    clicks += c; impressions += i; w += p * i; n++;
  }
  return { clicks, impressions, position: impressions ? +(w / impressions).toFixed(1) : null, days: n };
}

// ---------- tests ----------
/**
 * Clicks after a change against the clicks expected from before it, moved by however much the rest of the site moved.
 * Small numbers swing on their own, so a win needs a gap that chance would rarely produce.
 */
export function judge(before, after, restBefore, restAfter) {
  if (after.impressions < 50 && before.impressions < 50) return { verdict: 'too little data' };
  const drift = restBefore.clicks >= 30 ? restAfter.clicks / restBefore.clicks : 1;
  const expected = +(before.clicks * drift).toFixed(1);
  const z = after.clicks + expected ? +((after.clicks - expected) / Math.sqrt(after.clicks + expected)).toFixed(2) : 0;
  const moved = before.position !== null && after.position !== null && before.impressions >= 100 && after.impressions >= 100 ? +(before.position - after.position).toFixed(1) : 0;
  const verdict = z >= 1.64 ? 'better' : z <= -1.64 ? 'worse' : moved >= 1.5 ? 'ranks higher, clicks unproven' : moved <= -1.5 ? 'ranks lower, clicks unproven' : 'no clear change';
  return { verdict, expected, z, moved };
}

export function readTest(t, pageDays, siteDays, today) {
  t.results ||= {};
  for (const w of WINDOWS) {
    if (t.results[w] || addDays(t.date, w + LAG) > today) continue;
    const b = [addDays(t.date, -w), addDays(t.date, -1)], a = [addDays(t.date, 1), addDays(t.date, w)];
    const site = [sum(siteDays, ...b), sum(siteDays, ...a)];
    if (site[1].days < w) continue; // the export does not reach the end of the window yet
    const page = [sum(pageDays, ...b), sum(pageDays, ...a)];
    const rest = site.map((s, i) => ({ clicks: s.clicks - page[i].clicks }));
    t.results[w] = { before: page[0], after: page[1], ...judge(page[0], page[1], rest[0], rest[1]) };
  }
  return t;
}

/** What the finished tests say about each kind of change. Uses the longest window measured. */
export function lessons(tests) {
  return TYPES.map((type) => {
    const done = tests.filter((t) => t.type === type && !t.confounded).map((t) => t.results?.[28]).filter((r) => r && r.verdict !== 'too little data');
    const wins = done.filter((r) => r.verdict === 'better').length;
    const losses = done.filter((r) => r.verdict === 'worse').length;
    const gain = done.reduce((n, r) => n + r.after.clicks - r.expected, 0);
    // With no evidence the weight is 1. It moves only as results come in.
    return { type, tested: done.length, wins, losses, gain: +gain.toFixed(1), weight: +((2 * (wins + 1)) / (wins + losses + 2)).toFixed(2), reading: done.length < 3 ? 'too early to say' : wins > losses ? 'worth repeating' : losses > wins ? 'stop doing this' : 'no proof it helps' };
  });
}

// ---------- goal ----------
/** Where a site stands against the goal, and the growth each week it would take. No forecast from a handful of clicks. */
export function pace(days, goal, today = isoDay()) {
  const last = Object.keys(days).sort().at(-1);
  if (!last) return null;
  const now = sum(days, addDays(last, -27), last), was = sum(days, addDays(last, -55), addDays(last, -28));
  const perDay = +(now.clicks / 28).toFixed(2);
  const weeks = Math.max(1, (Date.parse(goal.by) - Date.parse(today)) / DAY / 7);
  const needWeekly = perDay ? Math.round(100 * ((goal.clicksPerDay / perDay) ** (1 / weeks) - 1)) : null;
  const enough = now.clicks >= 30 && was.clicks >= 30 && was.days >= 28;
  const weekly = enough ? (now.clicks / was.clicks) ** (1 / 4) - 1 : null;
  const forecast = weekly === null ? null : Math.round(perDay * (1 + weekly) ** weeks);
  return { last, perDay, impressionsPerDay: Math.round(now.impressions / 28), position: now.position, clicks: [was.clicks, now.clicks], impressions: [was.impressions, now.impressions], priorComplete: was.days >= 28, needWeekly, weekly: weekly === null ? null : Math.round(100 * weekly), forecast, onPace: forecast !== null && forecast >= goal.clicksPerDay };
}

/** Sudden falls worth looking at today. */
export function alerts(days) {
  const last = Object.keys(days).sort().at(-1);
  if (!last) return ['no data'];
  const a = sum(days, addDays(last, -6), last), b = sum(days, addDays(last, -13), addDays(last, -7));
  const out = [];
  if (b.impressions >= 100 && a.impressions < b.impressions * 0.6) out.push(`impressions fell from ${b.impressions} to ${a.impressions} in a week`);
  if (a.clicks + b.clicks >= 10 && (b.clicks - a.clicks) / Math.sqrt(a.clicks + b.clicks) >= 2) out.push(`clicks fell from ${b.clicks} to ${a.clicks} in a week`);
  return out;
}

// ---------- what to do next ----------
// Rough share of searchers who click at each position. An estimate used only to order the work.
const CTR = [0, 0.25, 0.13, 0.09, 0.06, 0.045, 0.035, 0.028, 0.022, 0.018, 0.015];
export const ctrAt = (p) => (p < 1 ? CTR[1] : p >= 10 ? (p > 20 ? 0.002 : 0.008) : CTR[Math.round(p)]);

export function opportunities({ sites, data, tests, today = isoDay() }) {
  const weight = Object.fromEntries(lessons(tests).map((l) => [l.type, l.weight]));
  const out = [], answered = [], inAnswers = [];
  for (const s of sites.filter((s) => !s.paused)) {
    const d = data[s.domain] || {};
    // Only the path of a page is matched, so ignoring your own brand name does not hide your whole site.
    const skip = (name) => { const n = name.toLowerCase().replace(/^https?:\/\/[^/]+/, ''); return (s.ignore || []).some((x) => n.includes(x.toLowerCase())); };
    const busy = (url) => tests.find((t) => t.url.replace(/\/$/, '') === url.replace(/\/$/, '') && addDays(t.date, 28 + LAG) > today);
    const add = (type, target, r, gain, why) => gain >= 1 && out.push({ site: s.domain, type, target, clicks: r.clicks, impressions: r.impressions, position: r.position, gain: +(gain * weight[type]).toFixed(1), why, waitUntil: busy(target) ? addDays(busy(target).date, 28 + LAG) : null });
    const ai = new Map((d.ai || []).map((a) => [a.name, a]));
    for (const row of d.pages || []) {
      if (skip(row.name)) continue;
      // Appearing inside an AI answer rarely brings a click, so judge a page only on its ordinary results.
      const a = ai.get(row.name) || { clicks: 0, impressions: 0 };
      if (a.impressions >= 50 && a.impressions >= row.impressions * 0.4) inAnswers.push({ site: s.domain, page: row.name, ai: a.impressions, aiClicks: a.clicks, impressions: row.impressions });
      const p = { ...row, clicks: Math.max(0, row.clicks - a.clicks), impressions: Math.max(0, row.impressions - a.impressions) };
      if (p.impressions < 80) continue;
      const have = p.clicks / p.impressions, want = ctrAt(p.position);
      if (p.position <= 10 && have < want * 0.5) add('title', p.name, p, (want - have) * p.impressions, `ranks ${p.position} but ${(have * 100).toFixed(1)}% click (about ${(want * 100).toFixed(1)}% is usual)`);
      else if (p.position > 10 && p.position <= 30) add('content', p.name, p, (ctrAt(5) - have) * p.impressions * 0.5, `ranks ${p.position}: close enough to page one to push`);
    }
    for (const q of d.queries || []) {
      if (skip(q.name) || q.impressions < 15) continue;
      if (q.position <= 3 && !q.clicks) answered.push({ site: s.domain, query: q.name, impressions: q.impressions, position: q.position });
      else if (q.position > 4 && q.position <= 25) add('content', q.name, q, (ctrAt(3) - q.clicks / q.impressions) * q.impressions * 0.5, `search ranks ${q.position}: answer it better on the page that already ranks`);
    }
  }
  return { next: out.sort((a, b) => b.gain - a.gain), answered: answered.sort((a, b) => b.impressions - a.impressions), inAnswers: inAnswers.sort((a, b) => b.ai - a.ai) };
}

// ---------- report ----------
export function growthMarkdown({ goal, sites, data, tests, today = isoDay() }) {
  const pc = (a, b, ok = true) => (ok && a ? `${b >= a ? '+' : ''}${Math.round((100 * (b - a)) / a)}%` : '–');
  const ps = sites.map((s) => ({ s, p: pace(data[s.domain]?.days || {}, goal, today), a: alerts(data[s.domain]?.days || {}) }));
  let md = `# Growth tracker\n\n${today}. Goal: **${goal.clicksPerDay.toLocaleString('en-US')} Google clicks a day by ${goal.by}**${goal.site ? `, proven on **${goal.site}**` : ''}. These are clicks from Google search only; other visits are not counted here.\n`;
  const g = ps.find((x) => x.s.domain === goal.site)?.p;
  if (g) md += `\n## Is the goal on pace?\n\n${g.onPace ? '**On pace.**' : '**Not on pace.**'} ${goal.site} gets **${g.perDay}** clicks a day. Reaching the goal in time needs ${g.needWeekly === null ? 'a first click' : `growth of ${g.needWeekly}% every week`}. ${g.weekly === null ? 'There are too few clicks to forecast.' : `At the last month's rate (${g.weekly}% a week) it would reach about ${g.forecast} a day.`}\n`;
  md += `\n## Sites (last 28 days)\n\n| Site | Clicks a day | Clicks, 28 days before → now | Impressions a day | Impressions change | Position | Watch |\n|---|---|---|---|---|---|---|\n`;
  for (const { s, p, a } of ps) md += p ? `| ${s.domain} | ${p.perDay} | ${p.priorComplete ? p.clicks[0] : '–'} → ${p.clicks[1]} | ${p.impressionsPerDay} | ${pc(...p.impressions, p.priorComplete)} | ${p.position ?? '–'} | ${a.join('; ') || (s.paused ? `watch only: ${s.paused}` : 'fine')} |\n` : `| ${s.domain} | – | – | – | – | – | no data |\n`;
  md += `\n## Tests\n\nEach change is judged on that page's own clicks, against what the rest of the site did over the same days.\n\n| Live since | Page | Type | What changed | 14 days | 28 days |\n|---|---|---|---|---|---|\n`;
  const cell = (t, w) => { const r = t.results?.[w]; return t.confounded ? 'not judged' : r ? `${r.verdict} (${r.before.clicks} → ${r.after.clicks} clicks)` : `due ${addDays(t.date, w + LAG)}`; };
  for (const t of [...tests].sort((a, b) => b.date.localeCompare(a.date))) md += `| ${t.date} | ${t.url.replace(/^https?:\/\/(www\.)?/, '')} | ${t.type} | ${t.what}${t.confounded ? ` _(${t.confounded})_` : ''} | ${cell(t, 14)} | ${cell(t, 28)} |\n`;
  if (!tests.length) md += '| – | none yet | | | | |\n';
  md += `\n## What has been learned\n\nThe weight decides what gets done next. It starts at 1 and moves only when a 28-day test finishes.\n\n| Kind of change | Finished tests | Better | Worse | Clicks gained | Weight | Reading |\n|---|---|---|---|---|---|---|\n${lessons(tests).map((l) => `| ${l.type} | ${l.tested} | ${l.wins} | ${l.losses} | ${l.gain} | ${l.weight} | ${l.reading} |`).join('\n')}\n`;
  const o = opportunities({ sites, data, tests, today });
  md += `\n## What to do next\n\nOrdered by estimated extra clicks per 28 days. Estimates are for ordering, not promises.\n\n| Site | Target | Type | Estimated gain | Why | Ready |\n|---|---|---|---|---|---|\n${o.next.slice(0, 20).map((x) => `| ${x.site} | ${x.target.replace(/^https?:\/\/(www\.)?/, '').replace(/\|/g, '/')} | ${x.type} | ${x.gain} | ${x.why} | ${x.waitUntil ? `wait: under test until ${x.waitUntil}` : 'yes'} |`).join('\n') || '| – | nothing with enough data | | | | |'}\n`;
  if (o.inAnswers.length) md += `\n## Pages shown mostly inside Google's AI answers\n\nGoogle gives the reader the answer, so few click. Keep the facts right (it is still exposure for the brand), but look for growth elsewhere, or add something an answer cannot replace: a calculator, a file, a form.\n\n${o.inAnswers.slice(0, 12).map((x) => `- ${x.page}: ${x.ai} of ${x.impressions} impressions in AI answers, ${x.aiClicks} clicks from them`).join('\n')}\n`;
  if (o.answered.length) md += `\n## Searches Google seems to answer by itself\n\nTop-three rankings with no clicks. A better title will rarely fix these; a tool, template or download gives a reason to visit.\n\n${o.answered.slice(0, 12).map((q) => `- ${q.query} (${q.site}, position ${q.position}, ${q.impressions} impressions)`).join('\n')}\n`;
  return md;
}

// ---------- files ----------
const readJson = (f, d) => (fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : d);
export function open(dir) {
  const f = path.join(dir, 'portfolio.json');
  if (!fs.existsSync(f)) throw new Error(`No portfolio.json in ${dir}. Create one: {"goal": {"clicksPerDay": 1000, "by": "YYYY-MM-DD", "site": "example.com"}, "sites": [{"domain": "example.com"}]}`);
  const { goal, sites } = readJson(f);
  const data = Object.fromEntries(sites.map((s) => [s.domain, readJson(path.join(dir, 'data', fileName(s.domain)), { days: {} })]));
  return { dir, goal, sites, data, tests: readJson(path.join(dir, 'tests.json'), []) };
}
export function save(p) {
  fs.mkdirSync(path.join(p.dir, 'data'), { recursive: true });
  for (const s of p.sites) fs.writeFileSync(path.join(p.dir, 'data', fileName(s.domain)), JSON.stringify(p.data[s.domain]));
  fs.writeFileSync(path.join(p.dir, 'tests.json'), JSON.stringify(p.tests, null, 2));
}
/** Merge saved captures into the history. Each file is removed once it has been stored, so old numbers cannot be read twice. */
export function ingest(p, today = isoDay()) {
  const folder = path.join(p.dir, 'capture');
  const read = [], problems = [];
  for (const s of p.sites) {
    const f = path.join(folder, fileName(s.domain));
    if (!fs.existsSync(f)) { problems.push(`${s.domain}: not captured`); continue; }
    try {
      const raw = JSON.parse(fs.readFileSync(f, 'utf8'));
      const d = p.data[s.domain];
      const days = parseDays(raw.days, s.domain);
      const queries = raw.queries && parseTable(raw.queries, s.domain, 'query');
      const pages = raw.pages && parseTable(raw.pages, s.domain, 'page');
      const ai = raw.ai && parseTable(raw.ai, s.domain, 'ai');
      const pageDays = Object.entries(raw.tests || {}).map(([id, c]) => [p.tests.find((t) => t.id === id && t.site === s.domain), parseDays(c, s.domain)]);
      if (!Object.keys(days).length) problems.push(`${s.domain}: the day table was empty`);
      Object.assign(d.days, days);
      if (queries) d.queries = queries;
      if (pages) d.pages = pages;
      if (ai) d.ai = ai;
      for (const [t, pd] of pageDays) if (t) readTest(t, pd, d.days, today);
      d.read = today;
      read.push(s.domain);
      fs.rmSync(f);
    } catch (e) { problems.push(`${s.domain}: ${e.message}`); }
  }
  return { read, problems };
}
export function addTest(p, { url, what, type, date = isoDay(), why = '' }) {
  if (!TYPES.includes(type)) throw new Error(`--type must be one of: ${TYPES.join(', ')}`);
  const host = new URL(url).hostname.replace(/^www\./, '');
  const site = p.sites.find((s) => host === s.domain || host.endsWith(`.${s.domain}`))?.domain;
  if (!site) throw new Error(`${host} is not in portfolio.json.`);
  const running = p.tests.find((t) => t.url === url && addDays(t.date, 28 + LAG) > date);
  if (running) throw new Error(`That page is under test until ${addDays(running.date, 28 + LAG)} (${running.what}). A second change now would make both impossible to judge.`);
  const t = { id: `t${p.tests.length + 1}`, site, url, type, what, why, date };
  p.tests.push(t);
  return t;
}
