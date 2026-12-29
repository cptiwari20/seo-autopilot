// Ground truth from the two places that record what search engines actually did:
// your server logs (which crawlers came, what they got) and Search Console (what people searched, what they clicked).
import fs from 'node:fs';
import zlib from 'node:zlib';
import readline from 'node:readline';
import net from 'node:net';
import { getJson } from './util.js';
import { googleClient, addDays, isoDay } from './google.js';

// ---------- server logs ----------
const BOTS = [
  ['Googlebot', /googlebot/i, 'search'], ['Bingbot', /bingbot/i, 'search'], ['OAI-SearchBot', /oai-searchbot/i, 'ai-search'],
  ['ChatGPT-User', /chatgpt-user/i, 'ai-search'], ['PerplexityBot', /perplexitybot/i, 'ai-search'], ['Perplexity-User', /perplexity-user/i, 'ai-search'],
  ['Claude-SearchBot', /claude-searchbot/i, 'ai-search'], ['Claude-User', /claude-user/i, 'ai-search'], ['Applebot', /applebot(?!-extended)/i, 'search'],
  ['DuckDuckBot', /duckduckbot/i, 'search'], ['YandexBot', /yandex(bot)?\//i, 'search'],
  ['GPTBot', /gptbot/i, 'ai-training'], ['ClaudeBot', /claudebot/i, 'ai-training'], ['CCBot', /ccbot/i, 'ai-training'], ['Bytespider', /bytespider/i, 'ai-training'],
  ['meta-externalagent', /meta-externalagent/i, 'ai-training'], ['Amazonbot', /amazonbot/i, 'ai-training'], ['Applebot-Extended', /applebot-extended/i, 'ai-training'],
  ['AhrefsBot', /ahrefsbot/i, 'seo-tool'], ['SemrushBot', /semrushbot/i, 'seo-tool'], ['MJ12bot', /mj12bot/i, 'seo-tool'],
];
const AI_REFERRERS = [['ChatGPT', /chatgpt\.com|chat\.openai\.com/], ['Perplexity', /perplexity\.ai/], ['Claude', /claude\.ai/], ['Gemini', /gemini\.google\.com/], ['Copilot', /copilot\.microsoft\.com/]];
const COMBINED = /^(\S+) \S+ \S+ \[([^\]]+)\] "(\S+) (\S+)[^"]*" (\d{3}) \S+(?: "([^"]*)" "([^"]*)")?/;
const pick = (o, keys) => keys.map((k) => o[k]).find((v) => v !== undefined && v !== null);

// Address ranges the crawler owners publish. Anyone can fake a user-agent; nobody can fake these.
const IP_LISTS = {
  Googlebot: 'https://developers.google.com/static/search/apis/ipranges/googlebot.json', Bingbot: 'https://www.bing.com/toolbox/bingbot.json',
  'OAI-SearchBot': 'https://openai.com/searchbot.json', 'ChatGPT-User': 'https://openai.com/chatgpt-user.json', GPTBot: 'https://openai.com/gptbot.json',
  PerplexityBot: 'https://www.perplexity.ai/perplexitybot.json', 'Perplexity-User': 'https://www.perplexity.ai/perplexity-user.json',
};
export function ipChecker(prefixes) {
  const list = new net.BlockList();
  for (const p of prefixes) {
    const cidr = p.ipv4Prefix || p.ipv6Prefix;
    if (cidr) list.addSubnet(cidr.split('/')[0], +cidr.split('/')[1], p.ipv4Prefix ? 'ipv4' : 'ipv6');
  }
  return (ip) => { const v = net.isIP(ip); return v ? list.check(ip, v === 6 ? 'ipv6' : 'ipv4') : false; };
}
export async function loadIpCheckers() {
  const out = {};
  await Promise.all(Object.entries(IP_LISTS).map(async ([bot, url]) => { const r = await getJson(url, { timeout: 15000 }); if (r.ok && r.data.prefixes?.length) out[bot] = ipChecker(r.data.prefixes); }));
  return out;
}

function parseLine(line) {
  if (line[0] === '{') {
    try {
      const o = JSON.parse(line);
      const p = pick(o, ['ClientRequestURI', 'path', 'requestPath', 'url', 'uri', 'request_uri']);
      const status = +pick(o, ['EdgeResponseStatus', 'status', 'statusCode', 'responseStatusCode', 'response_status']);
      if (!p || !status) return null;
      return { ip: String(pick(o, ['ClientIP', 'clientIp', 'client_ip', 'ip', 'remote_addr']) || ''), path: String(p), status, ua: String(pick(o, ['ClientRequestUserAgent', 'userAgent', 'user_agent', 'ua', 'http_user_agent']) || ''), ref: String(pick(o, ['ClientRequestReferer', 'referer', 'referrer', 'http_referer']) || ''), time: pick(o, ['EdgeStartTimestamp', 'timestamp', 'time', '@timestamp']) };
    } catch {
      return null;
    }
  }
  const m = line.match(COMBINED);
  return m ? { ip: m[1], time: m[2], path: m[4], status: +m[5], ref: m[6] || '', ua: m[7] || '' } : null;
}

/** Read access logs (combined format or JSON lines, optionally .gz) and report what each crawler did. */
export async function analyseLogs(files, { sitemapUrls = [], checkers = {} } = {}) {
  const bots = new Map();
  const referrals = new Map();
  const verified = new Map();
  let lines = 0, parsed = 0, first = null, last = null;
  for (const file of files) {
    const raw = fs.createReadStream(file);
    const input = file.endsWith('.gz') ? raw.pipe(zlib.createGunzip()) : raw;
    for await (const line of readline.createInterface({ input, crlfDelay: Infinity })) {
      lines++;
      const e = parseLine(line);
      if (!e) continue;
      parsed++;
      first ||= e.time;
      last = e.time || last;
      const bot = BOTS.find(([, re]) => re.test(e.ua));
      if (bot && checkers[bot[0]]) {
        const v = verified.get(bot[0]) || verified.set(bot[0], { real: 0, fake: 0 }).get(bot[0]);
        checkers[bot[0]](e.ip) ? v.real++ : v.fake++;
      }
      if (bot) {
        const b = bots.get(bot[0]) || bots.set(bot[0], { name: bot[0], kind: bot[2], hits: 0, ok: 0, redirects: 0, blocked: 0, notFound: 0, errors: 0, paths: new Map(), bad: new Map() }).get(bot[0]);
        b.hits++;
        const p = e.path.split('?')[0];
        b.paths.set(p, (b.paths.get(p) || 0) + 1);
        if (e.status < 300) b.ok++;
        else if (e.status < 400) b.redirects++;
        else {
          if (e.status === 404 || e.status === 410) b.notFound++;
          else if (e.status === 401 || e.status === 403 || e.status === 429) b.blocked++;
          else b.errors++;
          b.bad.set(`${e.status} ${p}`, (b.bad.get(`${e.status} ${p}`) || 0) + 1);
        }
      } else {
        const r = AI_REFERRERS.find(([, re]) => re.test(e.ref));
        if (r && e.status < 400) {
          const x = referrals.get(r[0]) || referrals.set(r[0], { source: r[0], visits: 0, pages: new Map() }).get(r[0]);
          x.visits++;
          const p = e.path.split('?')[0];
          x.pages.set(p, (x.pages.get(p) || 0) + 1);
        }
      }
    }
  }
  const top = (m, n = 8) => [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => ({ key: k, hits: v }));
  const list = [...bots.values()].sort((a, b) => b.hits - a.hits).map((b) => ({ ...b, uniquePaths: b.paths.size, paths: top(b.paths), bad: top(b.bad) }));
  const findings = [];
  for (const b of list) {
    if ((b.kind === 'ai-search' || b.kind === 'search') && b.blocked) findings.push({ severity: 'critical', title: `${b.name} was refused ${b.blocked} times (401/403/429)`, detail: 'A firewall, bot rule or rate limit is turning this crawler away. Pages it cannot fetch cannot be cited.', examples: b.bad.filter((x) => /^(401|403|429)/.test(x.key)).map((x) => x.key) });
    if ((b.kind === 'ai-search' || b.kind === 'search') && b.errors / b.hits > 0.05) findings.push({ severity: 'warning', title: `${b.name} hit server errors on ${Math.round((100 * b.errors) / b.hits)}% of requests`, detail: '', examples: b.bad.filter((x) => /^5/.test(x.key)).map((x) => x.key) });
    if (b.name === 'Googlebot' && b.notFound / b.hits > 0.1) findings.push({ severity: 'warning', title: `Googlebot got 404 on ${Math.round((100 * b.notFound) / b.hits)}% of requests`, detail: 'Crawl budget is being spent on missing pages. Redirect the ones that moved.', examples: b.bad.filter((x) => /^4(04|10)/.test(x.key)).map((x) => x.key) });
  }
  const checked = [...verified].map(([name, v]) => ({ name, ...v }));
  for (const v of checked) if (v.fake && v.real) findings.push({ severity: 'info', title: `${v.fake} of ${v.real + v.fake} "${v.name}" requests came from other addresses`, detail: 'They are impostors or old address ranges. They are still counted in the table above.', examples: [] });
  if (checked.length && checked.every((v) => !v.real)) findings.push({ severity: 'info', title: 'No crawler address could be confirmed', detail: 'If the site is behind a CDN, the log probably records the CDN\'s address instead of the visitor\'s. Log the original client address to use this check.', examples: [] });
  const seenAi = list.filter((b) => b.kind === 'ai-search').map((b) => b.name);
  const missingAi = ['OAI-SearchBot', 'PerplexityBot', 'Claude-SearchBot'].filter((n) => !seenAi.includes(n));
  if (parsed > 1000 && missingAi.length) findings.push({ severity: 'info', title: `No visits from: ${missingAi.join(', ')}`, detail: 'Either the log window is short, the site has not been discovered by these engines yet, or they are blocked before reaching the server (check the CDN).', examples: [] });
  const g = bots.get('Googlebot');
  const never = g && sitemapUrls.length ? sitemapUrls.map((u) => new URL(u).pathname).filter((p) => !g.paths.has(p) && !g.paths.has(p.replace(/\/$/, '')) && !g.paths.has(p + '/')) : [];
  if (never.length) findings.push({ severity: 'info', title: `${never.length} sitemap URLs were never fetched by Googlebot in this log window`, detail: 'Usually a sign of weak internal linking to those pages.', examples: never.slice(0, 15) });
  return { lines, parsed, first, last, bots: list, referrals: [...referrals.values()].map((r) => ({ ...r, pages: top(r.pages) })), findings, verified: checked, note: 'Crawlers are identified by user-agent, which anyone can fake. Treat surprising volumes with suspicion.' };
}

export function logsMarkdown(r) {
  let md = `# Crawler activity from server logs\n\n${r.parsed.toLocaleString('en-US')} requests read (${r.first} → ${r.last}).\n\n`;
  if (!r.parsed) return md + 'No lines could be parsed. Supported: Apache/Nginx combined format and JSON lines (Cloudflare, Vercel, generic).\n';
  md += `| Crawler | Kind | Requests | OK | Redirect | Refused | Not found | Server error | Pages |\n|---|---|---|---|---|---|---|---|---|\n`;
  for (const b of r.bots) md += `| ${b.name} | ${b.kind} | ${b.hits} | ${b.ok} | ${b.redirects} | ${b.blocked} | ${b.notFound} | ${b.errors} | ${b.uniquePaths} |\n`;
  if (!r.bots.length) md += `| _no known crawlers found_ | | | | | | | | |\n`;
  if (r.verified?.length) md += `\n## Real or fake?\n\nChecked against the address ranges each owner publishes.\n\n${r.verified.map((v) => `- **${v.name}:** ${v.real} genuine, ${v.fake} not from its published addresses`).join('\n')}\n`;
  md += `\n## Problems\n\n${r.findings.map((f) => `- **${f.title}** _(${f.severity})_${f.detail ? `\n  - ${f.detail}` : ''}${f.examples.map((e) => `\n  - ${e}`).join('')}`).join('\n') || 'None found.'}\n`;
  md += `\n## Visitors arriving from AI assistants\n\nAnalytics tools miss most of these, so the log is the better count.\n\n${r.referrals.map((x) => `- **${x.source}:** ${x.visits} visits — top pages: ${x.pages.slice(0, 5).map((p) => `${p.key} (${p.hits})`).join(', ')}`).join('\n') || 'None in this window.'}\n`;
  md += `\n## What each search crawler reads most\n\n${r.bots.filter((b) => b.kind !== 'seo-tool').slice(0, 8).map((b) => `- **${b.name}:** ${b.paths.slice(0, 6).map((p) => `${p.key} (${p.hits})`).join(', ')}`).join('\n')}\n\n> ${r.note}\n`;
  return md;
}

// ---------- Search Console ----------
function csvRows(file) {
  const text = fs.readFileSync(file, 'utf8').replace(/^﻿/, '');
  const rows = text.split(/\r?\n/).filter(Boolean).map((l) => l.match(/("([^"]|"")*"|[^,]*)(,|$)/g).map((c) => c.replace(/,$/, '').replace(/^"|"$/g, '').replace(/""/g, '"')));
  const head = rows.shift().map((h) => h.toLowerCase());
  const col = (re) => head.findIndex((h) => re.test(h));
  const [ci, ii, ti, pi] = [col(/clicks/), col(/impressions/), col(/ctr/), col(/position/)];
  if (ci < 0 || ii < 0) throw new Error(`${file} does not look like a Search Console export (no Clicks/Impressions columns).`);
  const kind = /page/.test(head[0]) ? 'page' : /quer/.test(head[0]) ? 'query' : null;
  if (!kind) throw new Error(`${file}: first column should be "Top queries" or "Top pages".`);
  return rows.map((r) => ({ [kind]: r[0], clicks: +r[ci] || 0, impressions: +r[ii] || 0, ctr: parseFloat(r[ti]) / (/%/.test(r[ti]) ? 100 : 1) || 0, position: +r[pi] || 0 }));
}

const roll = (rows, key) => {
  const m = new Map();
  for (const r of rows) {
    if (r[key] === undefined) continue;
    const x = m.get(r[key]) || m.set(r[key], { [key]: r[key], clicks: 0, impressions: 0, pos: 0 }).get(r[key]);
    x.clicks += r.clicks;
    x.impressions += r.impressions;
    x.pos += r.position * r.impressions;
  }
  return [...m.values()].map((x) => ({ ...x, position: +(x.pos / (x.impressions || 1)).toFixed(1), ctr: x.clicks / (x.impressions || 1) }));
};

/** Queries and pages that gained or lost the most clicks against the previous period of the same length. */
export function movers(now, before, key, n = 15) {
  const was = new Map(roll(before, key).map((r) => [r[key], r]));
  const cur = new Map(roll(now, key).map((r) => [r[key], r]));
  const all = [...new Set([...was.keys(), ...cur.keys()])].map((k) => {
    const a = cur.get(k), b = was.get(k);
    return { [key]: k, clicks: a?.clicks || 0, clicksBefore: b?.clicks || 0, change: (a?.clicks || 0) - (b?.clicks || 0), position: a?.position ?? null, positionBefore: b?.position ?? null };
  });
  const enough = (r) => Math.abs(r.change) >= Math.max(3, 0.2 * r.clicksBefore);
  return { up: all.filter((r) => r.change > 0 && enough(r)).sort((a, b) => b.change - a.change).slice(0, n), down: all.filter((r) => r.change < 0 && enough(r)).sort((a, b) => a.change - b.change).slice(0, n) };
}

export async function searchConsole({ csv = [], keyFile, client, property, days = 90, brand = '', sitemapUrls = [] }) {
  let rows = [];
  let previous = [];
  let joined = false;
  if (csv.length) for (const f of csv) rows.push(...csvRows(f));
  else {
    const g = client || (await googleClient(keyFile));
    const to = addDays(isoDay(Date.now()), -3);
    const from = addDays(to, -(days - 1));
    [rows, previous] = await Promise.all([g.search(property, { from, to }), g.search(property, { from: addDays(from, -days), to: addDays(from, -1) })]);
    joined = true;
  }
  const queries = roll(rows, 'query');
  const pages = roll(rows, 'page');
  const minImp = Math.max(10, Math.round((queries.reduce((n, q) => n + q.impressions, 0) / (queries.length || 1)) * 0.5));
  const isBrand = (q) => brand && q.toLowerCase().includes(brand.toLowerCase());
  const expected = (p) => (p <= 1.5 ? 0.15 : p <= 3 ? 0.06 : p <= 5 ? 0.03 : 0.015);
  // Clicks a query could add at a given position, from typical click rates. For ordering work, not a forecast.
  const gain = (q, pos) => Math.max(0, Math.round(q.impressions * (expected(pos) - q.ctr)));
  const out = {
    queryRows: queries.map(({ query, position, impressions }) => ({ query, position, impressions })),
    source: joined ? `API, last ${days} days` : 'CSV export', totals: { clicks: queries.reduce((n, q) => n + q.clicks, 0), impressions: queries.reduce((n, q) => n + q.impressions, 0), queries: queries.length, pages: pages.length },
    brandShare: brand && queries.length ? +(queries.filter((q) => isBrand(q.query)).reduce((n, q) => n + q.clicks, 0) / (queries.reduce((n, q) => n + q.clicks, 0) || 1)).toFixed(2) : null,
    striking: queries.filter((q) => q.position > 4 && q.position <= 20 && q.impressions >= minImp && !isBrand(q.query)).map((q) => ({ ...q, gain: gain(q, 3) })).sort((a, b) => b.gain - a.gain).slice(0, 40),
    lowCtr: queries.filter((q) => q.position <= 8 && q.impressions >= minImp * 2 && q.ctr < expected(q.position) && !isBrand(q.query)).map((q) => ({ ...q, gain: gain(q, q.position) })).sort((a, b) => b.gain - a.gain).slice(0, 25),
    questions: queries.filter((q) => /^(how|what|why|when|which|who|where|can|should|is|are|does|do)\b/.test(q.query)).sort((a, b) => b.impressions - a.impressions).slice(0, 25),
    deadPages: pages.filter((p) => p.clicks === 0 && p.impressions < 20).map((p) => p.page).slice(0, 50),
    invisible: pages.length && sitemapUrls.length ? sitemapUrls.filter((u) => !pages.some((p) => p.page === u || p.page === u.replace(/\/$/, '') || p.page === u + '/')).slice(0, 50) : [],
    cannibal: [],
    queryMovers: previous.length ? movers(rows, previous, 'query') : null,
    pageMovers: previous.length ? movers(rows, previous, 'page') : null,
  };
  if (joined) {
    const byQ = new Map();
    for (const r of rows) byQ.set(r.query, [...(byQ.get(r.query) || []), r]);
    for (const [q, rs] of byQ) {
      const tot = rs.reduce((n, r) => n + r.impressions, 0);
      const strong = rs.filter((r) => r.impressions / tot >= 0.2);
      if (strong.length > 1 && tot >= minImp * 2) out.cannibal.push({ query: q, impressions: tot, pages: strong.map((r) => r.page) });
    }
    out.cannibal = out.cannibal.sort((a, b) => b.impressions - a.impressions).slice(0, 20);
  }
  return out;
}

export function gscMarkdown(g) {
  const row = (q) => `| ${q.query} | ${q.impressions} | ${q.clicks} | ${(q.ctr * 100).toFixed(1)}% | ${q.position} |`;
  const gains = (list) => (list.length ? `| Query | Impressions | Clicks | CTR | Position | Possible extra clicks |\n|---|---|---|---|---|---|\n${list.map((q) => `${row(q)} ${q.gain ? '+' + q.gain : '–'} |`).join('\n')}` : '_none_');
  const moved = (m, key) => [...m.down, ...m.up].map((r) => `| ${r[key]} | ${r.clicksBefore} → ${r.clicks} | ${r.change > 0 ? '+' : ''}${r.change} | ${r.positionBefore ?? '–'} → ${r.position ?? '–'} |`).join('\n');
  const table = (list) => (list.length ? `| Query | Impressions | Clicks | CTR | Position |\n|---|---|---|---|---|\n${list.map(row).join('\n')}` : '_none_');
  let md = `# Search Console findings\n\nSource: ${g.source}. ${g.totals.clicks.toLocaleString('en-US')} clicks, ${g.totals.impressions.toLocaleString('en-US')} impressions, ${g.totals.queries} queries${g.totals.pages ? `, ${g.totals.pages} pages` : ''}.${g.brandShare !== null ? ` Branded searches bring ${Math.round(g.brandShare * 100)}% of clicks.` : ''}\n`;
  md += `\n## Fastest wins: queries ranking 5–20\n\nGoogle already considers the site relevant. Improve the ranking page (answer the query in its first paragraph, add internal links to it) before writing anything new. "Possible extra clicks" uses typical click rates at position 3; use it to order the work, not as a forecast.\n\n${gains(g.striking)}\n`;
  md += `\n## Ranking well but not getting clicked\n\nThe title and description are losing the click. Rewrite them to match what the searcher wants.\n\n${gains(g.lowCtr)}\n`;
  md += `\n## Questions people ask\n\nUse these as headings, worded the same way.\n\n${table(g.questions)}\n`;
  for (const [title, m, key] of [['Pages', g.pageMovers, 'page'], ['Queries', g.queryMovers, 'query']])
    if (m && (m.up.length || m.down.length)) md += `\n## ${title} that moved, against the previous period\n\nBiggest losses first. Check losing pages for outdated content or a stronger rival before writing new ones.\n\n| ${title.slice(0, -1).replace('Querie', 'Query')} | Clicks | Change | Position |\n|---|---|---|---|\n${moved(m, key)}\n`;
  if (g.cannibal.length) md += `\n## Two pages competing for one query\n\n${g.cannibal.map((c) => `- **${c.query}** (${c.impressions} impressions): ${c.pages.join(' , ')}`).join('\n')}\n`;
  if (g.deadPages.length) md += `\n## Pages with no clicks and almost no impressions\n\nImprove, merge into a stronger page with a redirect, or remove. Weak pages lower the standing of the whole site.\n\n${g.deadPages.map((p) => `- ${p}`).join('\n')}\n`;
  if (g.invisible.length) md += `\n## Sitemap pages that never appeared in search\n\n${g.invisible.map((p) => `- ${p}`).join('\n')}\n`;
  return md;
}
