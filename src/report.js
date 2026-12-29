// Turn results into files people read: REPORT.md, TODO.md, CHECKLIST.md and a self-contained report.html.
import { CATEGORIES } from './audit.js';

const ORDER = { critical: 0, warning: 1, info: 2 };
const sorted = (f) => [...f].sort((a, b) => ORDER[a.severity] - ORDER[b.severity]);
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const ICON = { pass: '✅', fail: '❌', manual: '👉' };

function findingMd(f) {
  let s = `- [ ] **${f.title}** _(${f.severity}${f.count > 1 ? `, ${f.count} URLs` : ''})_\n`;
  if (f.detail) s += `  - ${f.detail.split('\n').join('\n  - ')}\n`;
  if (f.fix) s += `  - Fix: ${f.fix}\n`;
  if (f.urls.length) s += f.urls.slice(0, 8).map((u) => `  - ${u}\n`).join('') + (f.count > 8 ? `  - …and ${f.count - 8} more (see report.json)\n` : '');
  return s;
}

export function todoMarkdown(a, x = {}) {
  const agent = sorted(a.findings.filter((f) => f.owner === 'agent'));
  const you = sorted(a.findings.filter((f) => f.owner === 'you'));
  const manual = a.checklist.filter((c) => c.status === 'manual');
  let md = `# SEO to-do for ${a.host}\n\nScore: **${a.overall}/100** · ${a.stats.crawled} URLs crawled · ${a.generatedAt.slice(0, 10)}\n\n`;
  if (x.delta) md += `**Since ${x.delta.since}:** score ${x.delta.from} → ${a.overall}.${x.delta.added.length ? ` New: ${x.delta.added.join('; ')}.` : ''}${x.delta.fixed.length ? ` Resolved: ${x.delta.fixed.join('; ')}.` : ''}\n\n`;
  md += `## The agent can fix these in the code (${agent.length})\n\n${agent.map(findingMd).join('') || 'Nothing open.\n'}\n`;
  if (x.stale?.length) md += `\n## Refresh queue (${x.stale.length} posts older than 90 days)\n\nRecheck every figure against its source, update what changed, set the updated date.\n\n${x.stale.slice(0, 15).map((s) => `- [ ] ${s.file} — ${s.ageDays} days`).join('\n')}\n\n`;
  md += `## These need you (${you.length + manual.length})\n\nAccounts, DNS, firewall rules and sign-offs an agent cannot or should not do alone.\n\n${you.map(findingMd).join('')}`;
  md += manual.map((c) => `- [ ] **${c.label}**\n  - ${c.how}\n`).join('');
  return md;
}

export function checklistMarkdown(a) {
  const n = (s) => a.checklist.filter((c) => c.status === s).length;
  return `# Launch checklist for ${a.host}\n\n${n('pass')} passing · ${n('fail')} failing · ${n('manual')} to confirm by hand\n\n` + a.checklist.map((c) => `- ${ICON[c.status]} ${c.label}${c.status !== 'pass' && c.how ? `\n  - ${c.how}` : ''}`).join('\n') + '\n';
}

export function reportMarkdown(a, x = {}) {
  let md = `# SEO report: ${a.host}\n\n**Overall ${a.overall}/100** · ${a.stats.crawled} URLs crawled${a.stats.truncated ? ' (crawl limit reached; raise maxPages for full coverage)' : ''} · ${a.stats.indexable} indexable · ${a.stats.sitemapUrls} in sitemap · ${a.generatedAt.slice(0, 10)}\n\n`;
  md += `| Area | Score | Critical | Warnings |\n|---|---|---|---|\n`;
  for (const c of CATEGORIES) {
    const fs = a.findings.filter((f) => f.category === c);
    md += `| ${c} | ${a.scores[c]} | ${fs.filter((f) => f.severity === 'critical').length} | ${fs.filter((f) => f.severity === 'warning').length} |\n`;
  }
  md += `\nScores start at 100 and lose 25 per critical issue, 8 per warning and 2 per note. They rank what to fix; they do not predict rankings.\n`;
  if (a.psi.ok) md += `\n## Speed (PageSpeed Insights, mobile)\n\nPerformance ${a.psi.performance} · SEO ${a.psi.seo} · Accessibility ${a.psi.accessibility} · Best practices ${a.psi.bestPractices}. ${a.psi.summary} ${a.psi.field ? 'Real users: ' + a.psi.fieldSummary : 'No real-user data yet (not enough Chrome traffic).'}\n`;
  else md += `\n## Speed\n\nPageSpeed Insights was not run: ${a.psi.error}.\n`;
  md += `\n## Crawler access\n\n| Crawler | Homepage status |\n|---|---|\n${a.botAccess.map((b) => `| ${b.name} | ${b.status || b.error} |`).join('\n')}\n\nTraining-only bots blocked in robots.txt: ${a.robots.trainingBotsBlocked.join(', ') || 'none'}. llms.txt: ${a.llmsTxt ? 'present' : 'absent'} (optional; server-log studies show AI search bots rarely fetch it).\n`;
  if (x.authority) md += `\n## Authority signals\n\n${x.authority.signals.map((s) => `- **${s.name}:** ${s.value}\n  - ${s.hint}`).join('\n')}\n\n${x.authority.notes.map((n) => `> ${n}`).join('\n>\n')}\n`;
  for (const c of CATEGORIES) {
    const fs = sorted(a.findings.filter((f) => f.category === c));
    if (fs.length) md += `\n## ${c}\n\n${fs.map(findingMd).join('')}`;
  }
  if (a.semantics?.focus != null) md += `\n## Topical focus\n\nThe site's pages centre on: **${a.semantics.coreTerms.join(', ')}**. Average closeness of pages to that centre: ${a.semantics.focus} (0–1; estimated from page text, useful for comparing runs, not as an absolute).\n`;
  if (a.semantics?.linkIdeas?.length) md += `\n## Internal links worth adding\n\nRelated pages that do not link to each other.\n\n${a.semantics.linkIdeas.slice(0, 30).map((l) => `- ${l.from} → ${l.to}`).join('\n')}\n`;
  md += `\n## Pages the site's own links treat as most important\n\n${a.topPages.map((p) => `- ${p.url} (${p.inlinks} internal links in)`).join('\n')}\n`;
  return md;
}

export function keywordsMarkdown(k) {
  const sec = (title, why, list) => `\n## ${title} (${list.length})\n\n${why}\n\n${list.slice(0, 40).map((x) => `- ${x.keyword}${x.volume != null ? ` (${x.volume.toLocaleString('en-US')}/month)` : ''}`).join('\n') || '_none found_'}\n`;
  return `# Keyword ideas\n\nSeeds: ${k.seeds.join(', ')} · ${k.total} phrases from Google Autocomplete, grouped by what the searcher is trying to do. These are real queries people type${k.volumes ? '. Monthly volumes are Keywords Everywhere estimates' : ', without search volumes (set KEYWORDS_EVERYWHERE_API_KEY, or use Search Console data)'}.${k.volumeError ? ` Volumes could not be loaded: ${k.volumeError}.` : ''}\n`
    + sec('Decide', 'Closest to buying. Cover these with pricing, review and "best for" pages.', k.decide)
    + sec('Compare', 'The searcher is choosing between options. Cover with honest comparison and alternatives pages.', k.compare)
    + sec('Explain', 'Early research. Cover with guides that answer the question in the first sentence.', k.explain)
    + sec('Act', 'The searcher wants a tool, template or how-to. Cover with product and template pages.', k.act)
    + (k.competitorsMentioned.length ? `\n## Names searchers compare you with\n\n${k.competitorsMentioned.map((c) => `- ${c.name} (${c.mentions})`).join('\n')}\n` : '');
}

const METRICS = [
  ['Pages in sitemap', 'sitemapUrls'], ['Content pages (blog, guides, compare…)', 'contentUrls'], ['Words on homepage', 'homeWords'],
  ['Open PageRank (0–10)', 'openPageRank'], ['Domain age (years)', 'domainAgeYears'], ['Official profiles in sameAs', 'sameAs'], ['Homepage response (ms, lower is better)', 'responseMs'],
];
export function compareMarkdown(c) {
  const sites = [c.me, ...c.competitors].filter((s) => !s.error);
  let md = `# Competitor comparison\n\n| Metric | ${sites.map((s) => s.host).join(' | ')} |\n|---|${sites.map(() => '---').join('|')}|\n`;
  for (const [label, key] of METRICS) md += `| ${label} | ${sites.map((s) => s[key] ?? '–').join(' | ')} |\n`;
  md += `| Tranco rank (lower is better) | ${sites.map((s) => (s.trancoRank ? '#' + s.trancoRank.toLocaleString('en-US') : 'not in top 1M')).join(' | ')} |\n`;
  md += `| Schema types on homepage | ${sites.map((s) => s.schemaTypes.join(', ') || 'none').join(' | ')} |\n`;
  for (const s of c.competitors.filter((s) => s.error)) md += `\n${s.site} could not be loaded: ${s.error}\n`;
  md += `\n## How each competitor structures its content\n\nTheir largest URL folders. A folder with hundreds of pages is a template they scale.\n\n${c.competitors.filter((s) => !s.error).map((s) => `**${s.host}**\n\n${s.sections.map((x) => `- \`${x.section}\` — ${x.pages} pages, e.g. ${x.example}`).join('\n') || '- no sitemap found'}`).join('\n\n')}\n`;
  md += `\n## Topics competitors cover that you do not\n\nFrom their sitemaps. Words that appear in competitors' URLs and nowhere in yours. Treat these as leads to check, then keep only the ones close to what you sell.\n\n${c.gapTerms.map((t) => `- **${t.term}** — ${t.pages} pages across ${t.competitors} competitor${t.competitors > 1 ? 's' : ''}`).join('\n') || '_No sitemap data to compare._'}\n`;
  md += `\n## Example competitor pages with no equivalent on your site\n\n${c.gapPages.slice(0, 40).map((g) => `- ${g.url}`).join('\n') || '_none_'}\n`;
  return md;
}

// ---------- HTML dashboard ----------
const colour = (n) => (n >= 90 ? '#15803d' : n >= 60 ? '#b45309' : '#b91c1c');
function ring(score) {
  const c = 2 * Math.PI * 52;
  return `<svg viewBox="0 0 120 120" width="140" height="140" role="img" aria-label="Overall score ${score} out of 100"><circle cx="60" cy="60" r="52" fill="none" stroke="#e5e7eb" stroke-width="10"/><circle cx="60" cy="60" r="52" fill="none" stroke="${colour(score)}" stroke-width="10" stroke-linecap="round" stroke-dasharray="${(c * score) / 100} ${c}" transform="rotate(-90 60 60)"/><text x="60" y="68" text-anchor="middle" font-size="34" font-weight="700" fill="#111827">${score}</text></svg>`;
}
const bar = (label, value, max, text, col = '#2563eb') => `<div class="bar"><span class="bl">${esc(label)}</span><span class="bt"><span style="width:${max ? Math.max(1, (100 * value) / max) : 0}%;background:${col}"></span></span><span class="bv">${esc(text ?? value)}</span></div>`;

/** Score over time, once there are at least two runs. */
function trend(history = []) {
  const h = history.slice(-26);
  if (h.length < 2) return '';
  const W = 860, H = 150, px = (i) => 34 + (i * (W - 60)) / (h.length - 1), py = (v) => 12 + ((100 - v) * (H - 40)) / 100;
  const grid = [0, 50, 100].map((v) => `<line x1="34" x2="${W - 26}" y1="${py(v)}" y2="${py(v)}" stroke="#e5e7eb"/><text x="26" y="${py(v) + 4}" text-anchor="end" font-size="11" fill="#6b7280">${v}</text>`).join('');
  const dots = h.map((r, i) => `<circle cx="${px(i)}" cy="${py(r.overall)}" r="4" fill="#2563eb"><title>${esc(r.date)}: ${r.overall}/100, ${Object.keys(r.issues || {}).length} open issues</title></circle>`).join('');
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Score from ${h[0].overall} on ${esc(h[0].date)} to ${h.at(-1).overall} on ${esc(h.at(-1).date)}">${grid}<polyline fill="none" stroke="#2563eb" stroke-width="2" points="${h.map((r, i) => `${px(i)},${py(r.overall)}`).join(' ')}"/>${dots}<text x="34" y="${H - 6}" font-size="11" fill="#6b7280">${esc(h[0].date)}</text><text x="${W - 26}" y="${H - 6}" text-anchor="end" font-size="11" fill="#6b7280">${esc(h.at(-1).date)}</text></svg>`;
}

export function reportHtml(a, x = {}) {
  const sev = (s) => a.findings.filter((f) => f.severity === s).length;
  const section = (title, body) => (body ? `<section><h2>${title}</h2>${body}</section>` : '');
  const findings = sorted(a.findings).map((f) => `<details class="f ${f.severity}"><summary><span class="tag ${f.severity}">${f.severity}</span> ${esc(f.title)} <span class="muted">· ${esc(f.category)} · ${f.owner === 'agent' ? 'agent can fix' : 'needs you'}</span></summary>${f.detail ? `<p>${esc(f.detail).replace(/\n/g, '<br>')}</p>` : ''}${f.fix ? `<p><b>Fix:</b> ${esc(f.fix)}</p>` : ''}${f.urls.length ? `<ul>${f.urls.map((u) => `<li>${esc(u)}</li>`).join('')}</ul>` : ''}</details>`).join('');
  const checklist = `<ul class="cl">${a.checklist.map((c) => `<li class="${c.status}"><span>${ICON[c.status]}</span><div>${esc(c.label)}${c.status !== 'pass' && c.how ? `<br><small>${esc(c.how)}</small>` : ''}</div></li>`).join('')}</ul>`;
  const psi = a.psi.ok ? ['performance', 'seo', 'accessibility', 'bestPractices'].map((k) => bar({ performance: 'Performance', seo: 'SEO', accessibility: 'Accessibility', bestPractices: 'Best practices' }[k], a.psi[k], 100, a.psi[k], colour(a.psi[k]))).join('') + `<p class="muted">${esc(a.psi.summary)} ${esc(a.psi.field ? 'Real users: ' + a.psi.fieldSummary : 'No real-user data yet.')}</p>` : `<p class="muted">PageSpeed Insights not run: ${esc(a.psi.error)}.</p>`;
  const auth = x.authority ? `<table>${x.authority.signals.map((s) => `<tr><th>${esc(s.name)}</th><td>${esc(s.value)}<br><small>${esc(s.hint)}</small></td></tr>`).join('')}</table>${x.authority.notes.map((n) => `<p class="muted">${esc(n)}</p>`).join('')}` : '';
  let cmp = '';
  if (x.compare) {
    const sites = [x.compare.me, ...x.compare.competitors].filter((s) => !s.error);
    cmp = METRICS.filter(([, k]) => sites.some((s) => s[k] != null)).map(([label, key]) => {
      const max = Math.max(...sites.map((s) => s[key] || 0));
      return `<h3>${esc(label)}</h3>` + sites.map((s, i) => bar(s.host, s[key] || 0, max, s[key] ?? '–', i === 0 ? '#2563eb' : '#94a3b8')).join('');
    }).join('') + (x.compare.gapTerms.length ? `<h3>Topics competitors cover that you do not</h3><p>${x.compare.gapTerms.slice(0, 30).map((t) => `<span class="chip">${esc(t.term)} <small>${t.pages}</small></span>`).join(' ')}</p>` : '');
  }
  const kw = x.keywords ? ['decide', 'compare', 'explain', 'act'].map((b) => `<h3>${b[0].toUpperCase() + b.slice(1)} (${x.keywords[b].length})</h3><p>${x.keywords[b].slice(0, 25).map((k) => `<span class="chip">${esc(k.keyword)}</span>`).join(' ') || '<span class="muted">none</span>'}</p>`).join('') : '';
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>SEO report: ${esc(a.host)}</title><style>
*{box-sizing:border-box}body{font:15px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif;color:#111827;background:#f8fafc;margin:0}main{max-width:980px;margin:0 auto;padding:32px 20px 80px}
h1{font-size:24px;margin:0}h2{font-size:18px;margin:0 0 14px}h3{font-size:14px;margin:18px 0 6px;color:#374151}section{background:#fff;border:1px solid #e5e7eb;border-radius:12px;padding:22px;margin-top:18px}
.top{display:flex;gap:28px;align-items:center;flex-wrap:wrap}.muted,small{color:#6b7280}.kpis{display:flex;gap:22px;flex-wrap:wrap;margin-top:10px}.kpis b{display:block;font-size:22px}
.bar{display:grid;grid-template-columns:minmax(120px,220px) 1fr 70px;gap:10px;align-items:center;margin:5px 0}.bt{background:#eef2f7;border-radius:6px;height:12px;overflow:hidden}.bt span{display:block;height:100%;border-radius:6px}.bv{text-align:right;font-variant-numeric:tabular-nums}.bl{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.tag{font-size:11px;text-transform:uppercase;letter-spacing:.04em;padding:2px 7px;border-radius:99px;font-weight:600}.tag.critical{background:#fee2e2;color:#991b1b}.tag.warning{background:#fef3c7;color:#92400e}.tag.info{background:#e0e7ff;color:#3730a3}
details.f{border-top:1px solid #f1f5f9;padding:10px 0}details.f summary{cursor:pointer}details.f ul{margin:6px 0;padding-left:20px;color:#374151;font-size:13px;word-break:break-all}details.f p{margin:8px 0}
.cl{list-style:none;padding:0;margin:0}.cl li{display:flex;gap:10px;padding:7px 0;border-top:1px solid #f1f5f9}table{border-collapse:collapse;width:100%}th,td{text-align:left;padding:8px 10px;border-top:1px solid #f1f5f9;vertical-align:top}th{width:220px;font-weight:600}
.chip{display:inline-block;background:#f1f5f9;border-radius:99px;padding:3px 10px;margin:3px 2px;font-size:13px}
</style></head><body><main>
<section class="top">${ring(a.overall)}<div><h1>${esc(a.host)}</h1><p class="muted">${esc(a.generatedAt.slice(0, 10))} · ${a.stats.crawled} URLs crawled${a.stats.truncated ? ' (limit reached)' : ''} · ${a.stats.indexable} indexable · ${a.stats.sitemapUrls} in sitemap</p><div class="kpis"><div><b style="color:#b91c1c">${sev('critical')}</b>critical</div><div><b style="color:#b45309">${sev('warning')}</b>warnings</div><div><b>${sev('info')}</b>notes</div><div><b>${a.checklist.filter((c) => c.status === 'pass').length}/${a.checklist.length}</b>checklist</div></div></div></section>
${section('Scores by area', CATEGORIES.map((c) => bar(c, a.scores[c], 100, a.scores[c], colour(a.scores[c]))).join(''))}
${section('Score over time', trend(x.history))}
${section('What to fix', findings || '<p>Nothing open.</p>')}
${section('Launch checklist', checklist)}
${section('Speed (mobile)', psi)}
${section('Crawler access', `<table>${a.botAccess.map((b) => `<tr><th>${esc(b.name)}</th><td>${b.status === 200 ? '✅ 200' : '❌ ' + esc(b.status || b.error)}</td></tr>`).join('')}</table>`)}
${section('Authority signals', auth)}
${section('You vs competitors', cmp)}
${section('Keyword ideas by intent', kw)}
</main></body></html>`;
}
