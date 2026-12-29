// Did it work? Index status, before/after effect of each change, rank history, and GA4 traffic.
import { mapLimit } from './util.js';
import { addDays, isoDay } from './google.js';

// ---------- index status ----------
/** Inspect the sitemap URLs that were checked longest ago. `state` is {url: {checked, verdict, ...}}, updated in place. */
export async function indexStatus({ client, property, urls, state, limit = 50, today = isoDay(Date.now()) }) {
  for (const u of Object.keys(state)) if (!urls.includes(u)) delete state[u];
  const due = [...urls].sort((a, b) => (state[a]?.checked || '').localeCompare(state[b]?.checked || '')).slice(0, limit);
  const errors = [];
  await mapLimit(due, 4, async (u) => {
    try {
      const r = await client.inspect(property, u);
      state[u] = { checked: today, verdict: r.verdict || 'UNKNOWN', state: r.coverageState || '', lastCrawl: r.lastCrawlTime || '', googleCanonical: r.googleCanonical || '', userCanonical: r.userCanonical || '' };
    } catch (e) {
      errors.push(e.message);
    }
  });
  if (due.length && errors.length === due.length) throw new Error(errors[0]);
  const rows = Object.entries(state).map(([url, s]) => ({ url, ...s }));
  const notIndexed = rows.filter((r) => r.verdict !== 'PASS');
  return {
    total: urls.length, known: rows.length, inspected: due.length - errors.length, errors: errors.length,
    indexed: rows.length - notIndexed.length, notIndexed,
    otherCanonical: rows.filter((r) => r.googleCanonical && r.userCanonical && r.googleCanonical !== r.userCanonical),
    // Google-known-but-skipped pages need better content first; asking again does not help those.
    request: notIndexed.filter((r) => /unknown to google|discovered/i.test(r.state)).slice(0, 10),
  };
}
export function indexMarkdown(r, property) {
  const link = (u) => `https://search.google.com/search-console/inspect?resource_id=${encodeURIComponent(property)}&id=${encodeURIComponent(u)}`;
  const groups = new Map();
  for (const x of r.notIndexed) groups.set(x.state || x.verdict, [...(groups.get(x.state || x.verdict) || []), x]);
  let md = `# Google index status\n\n${r.indexed} of ${r.known} inspected pages are indexed (${r.total} in the sitemap; ${r.inspected} inspected this run${r.errors ? `, ${r.errors} failed` : ''}).\n`;
  md += `\n## Request indexing by hand\n\nGoogle offers no API for ordinary pages. Open each link and press **Request indexing** (about 10 a day are accepted).\n\n${r.request.map((x) => `- [ ] ${x.url}\n  - ${link(x.url)}`).join('\n') || '_Nothing waiting._'}\n`;
  md += `\n## Not indexed, by reason\n`;
  for (const [why, xs] of [...groups].sort((a, b) => b[1].length - a[1].length)) md += `\n**${why}** (${xs.length})\n\n${xs.slice(0, 20).map((x) => `- ${x.url}${x.lastCrawl ? ` (last crawled ${x.lastCrawl.slice(0, 10)})` : ''}`).join('\n')}\n`;
  if (!r.notIndexed.length) md += '\n_None._\n';
  md += `\n"Crawled - currently not indexed" means Google read the page and passed on it. Improve or merge those; requesting again rarely helps.\n`;
  if (r.otherCanonical.length) md += `\n## Google chose a different canonical\n\n${r.otherCanonical.slice(0, 20).map((x) => `- ${x.url} → Google uses ${x.googleCanonical}`).join('\n')}\n`;
  return md;
}

// ---------- effect of changes ----------
const WINDOWS = [7, 14, 28, 56];
const LAG = 3; // Search Console data settles after about three days.
const total = (rows) => {
  const t = rows.reduce((a, r) => ({ clicks: a.clicks + r.clicks, impressions: a.impressions + r.impressions, w: a.w + r.position * r.impressions }), { clicks: 0, impressions: 0, w: 0 });
  return { clicks: t.clicks, impressions: t.impressions, position: t.impressions ? +(t.w / t.impressions).toFixed(1) : null };
};
/** Prefers "no verdict" to a flattering one. */
export function verdict(before, after) {
  if (before.impressions < 50 || after.impressions < 10) return 'too little data';
  const pos = before.position - after.position; // positive = moved up
  const clicks = after.clicks - before.clicks;
  const clicksUp = clicks >= Math.max(3, before.clicks * 0.15);
  const clicksDown = -clicks >= Math.max(3, before.clicks * 0.15);
  if ((clicksUp && pos > -1) || (pos >= 1 && !clicksDown && after.impressions >= before.impressions * 0.8)) return 'better';
  if ((clicksDown && pos < 1) || (pos <= -1 && !clicksUp)) return 'worse';
  return clicksUp || clicksDown || Math.abs(pos) >= 1 ? 'mixed' : 'no clear change';
}
/** Fill in each window that has finished. Finished windows are stored and never recomputed. */
export async function measureChanges({ client, property, changes, today = isoDay(Date.now()) }) {
  let measured = 0;
  for (const c of changes) {
    c.results ||= {};
    for (const w of WINDOWS) {
      if (c.results[w] || addDays(c.date, w + LAG) > today) continue;
      const span = [{ from: addDays(c.date, -w), to: addDays(c.date, -1) }, { from: addDays(c.date, 1), to: addDays(c.date, w) }];
      const [b, a, sb, sa] = await Promise.all([...span.map((s) => client.search(property, { ...s, dimensions: ['date'], page: c.url })), ...span.map((s) => client.search(property, { ...s, dimensions: ['date'] }))]);
      const before = total(b), after = total(a), siteB = total(sb), siteA = total(sa);
      c.results[w] = { before, after, siteClicks: siteB.clicks ? Math.round((100 * (siteA.clicks - siteB.clicks)) / siteB.clicks) : null, verdict: verdict(before, after) };
      measured++;
    }
  }
  return measured;
}
export function impactMarkdown(changes, today = isoDay(Date.now())) {
  let md = `# Did the changes work?\n\nEach change is compared with the same number of days before it, for that exact URL, using Search Console. "Whole site" shows how all clicks moved over the same days: if the site moved the same way, the change may not be the cause.\n`;
  for (const c of [...changes].sort((a, b) => b.date.localeCompare(a.date))) {
    const others = changes.filter((o) => o !== c && o.url === c.url && Math.abs(new Date(o.date) - new Date(c.date)) < 56 * 864e5);
    md += `\n## ${c.date}: ${c.note}\n\n${c.url}\n\n`;
    const done = WINDOWS.filter((w) => c.results?.[w]);
    if (done.length) md += `| Days | Clicks | Impressions | Position | Whole site | Verdict |\n|---|---|---|---|---|---|\n${done.map((w) => { const r = c.results[w]; return `| ${w} | ${r.before.clicks} → ${r.after.clicks} | ${r.before.impressions} → ${r.after.impressions} | ${r.before.position ?? '–'} → ${r.after.position ?? '–'} | ${r.siteClicks === null ? '–' : (r.siteClicks > 0 ? '+' : '') + r.siteClicks + '%'} | ${r.verdict} |`; }).join('\n')}\n`;
    const next = WINDOWS.find((w) => !c.results?.[w] && addDays(c.date, w + LAG) > today);
    if (next) md += `${done.length ? '\n' : ''}Next measurement: ${addDays(c.date, next + LAG)}.\n`;
    if (others.length) md += `\nThis page was also changed on ${others.map((o) => o.date).join(', ')}, so the effects cannot be separated.\n`;
  }
  return md + (changes.length ? '' : '\nNo changes recorded yet. Record one with: `seo impact --add <url> "what changed"`\n');
}

// ---------- rank history ----------
/** Add today's positions for the tracked queries. One entry per day, a year kept. */
export function trackRanks(history, queries, tracked, date = isoDay(Date.now())) {
  const by = new Map(queries.map((q) => [q.query.toLowerCase(), q.position]));
  const names = tracked.length ? tracked.map((t) => t.toLowerCase()) : Object.keys(history.at(-1)?.positions || {}).length ? Object.keys(history.at(-1).positions) : [...queries].sort((a, b) => b.impressions - a.impressions).slice(0, 20).map((q) => q.query.toLowerCase());
  const entry = { date, positions: Object.fromEntries(names.map((n) => [n, by.get(n) ?? null])) };
  return [...history.filter((h) => h.date !== date), entry].slice(-366);
}
export function ranksMarkdown(history) {
  const now = history.at(-1);
  if (!now) return '';
  const prev = history.at(-2);
  const rows = Object.entries(now.positions).map(([q, p]) => {
    const best = Math.min(...history.map((h) => h.positions[q]).filter((x) => x != null));
    const was = prev?.positions[q];
    const move = p != null && was != null ? +(was - p).toFixed(1) : null;
    return `| ${q} | ${p ?? 'not seen'} | ${move === null ? '–' : move > 0 ? `▲ ${move}` : move < 0 ? `▼ ${-move}` : '='} | ${Number.isFinite(best) ? best : '–'} |`;
  });
  return `\n## Tracked keywords\n\nAverage Google position from Search Console${prev ? `, compared with ${prev.date}` : ''}.\n\n| Keyword | Position | Change | Best |\n|---|---|---|---|\n${rows.join('\n')}\n`;
}

// ---------- GA4 ----------
const AI = /chatgpt|openai|perplexity|claude\.ai|gemini|copilot|deepseek|mistral|grok/i;
export async function analyticsReport({ client, propertyId, days = 28 }) {
  const dateRanges = [{ startDate: `${days}daysAgo`, endDate: 'yesterday' }];
  const metrics = [{ name: 'sessions' }, { name: 'keyEvents' }];
  const orderBys = [{ metric: { metricName: 'sessions' }, desc: true }];
  const run = (dimensions, extra = {}) => client.analytics(propertyId, { dateRanges, metrics, orderBys, limit: 250, dimensions: dimensions.map((name) => ({ name })), ...extra });
  const [channels, landing, sources] = await Promise.all([
    run(['sessionDefaultChannelGroup']),
    run(['landingPage'], { dimensionFilter: { filter: { fieldName: 'sessionDefaultChannelGroup', stringFilter: { value: 'Organic Search' } } } }),
    run(['sessionSource', 'landingPage']),
  ]);
  const row = (r) => ({ name: r.dims[0], page: r.dims[1], sessions: r.nums[0], keyEvents: r.nums[1] });
  const pages = landing.map(row);
  return { days, channels: channels.map(row), pages, ai: sources.map(row).filter((r) => AI.test(r.name)), noConversion: pages.filter((p) => p.sessions >= 50 && !p.keyEvents) };
}
export function analyticsMarkdown(r) {
  const t = (head, rows) => (rows.length ? `| ${head} | Sessions | Key events |\n|---|---|---|\n${rows.join('\n')}` : '_none_');
  return `# Traffic from Google Analytics\n\nLast ${r.days} days.\n\n## By channel\n\n${t('Channel', r.channels.map((c) => `| ${c.name} | ${c.sessions} | ${c.keyEvents} |`))}\n\n## Search landing pages\n\n${t('Page', r.pages.slice(0, 25).map((c) => `| ${c.name} | ${c.sessions} | ${c.keyEvents} |`))}\n\n## Visits from AI assistants\n\nMany AI visits arrive with no source, so this is a minimum.\n\n${t('Source and page', r.ai.slice(0, 25).map((c) => `| ${c.name} → ${c.page} | ${c.sessions} | ${c.keyEvents} |`))}\n\n## Search traffic that never converts\n\nAt least 50 search visits and no key event. Fix the offer or call to action here before writing new posts.\n\n${r.noConversion.map((p) => `- ${p.name} (${p.sessions} sessions)`).join('\n') || '_none_'}\n`;
}
