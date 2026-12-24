#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { audit } from '../src/audit.js';
import { authority, keywords, compare, vet } from '../src/research.js';
import { lintPost, staleContent } from '../src/lint.js';
import { analyseLogs, logsMarkdown, searchConsole, gscMarkdown } from '../src/telemetry.js';
import { visibility, visibilityMarkdown, recordVisibility, plan, hasClaudeCli } from '../src/visibility.js';
import { listings, listingsMarkdown, defaultBrand, readHome, applyProfile } from '../src/listings.js';
import { reportMarkdown, todoMarkdown, checklistMarkdown, keywordsMarkdown, compareMarkdown, reportHtml } from '../src/report.js';
import { init } from '../src/init.js';
import { loadConfig, writeOut, bareHost } from '../src/util.js';

const HELP = `seo-autopilot — one command to check everything that decides whether a site can rank.

  seo run [url]                 Everything at once: audit, authority, keywords, competitors, listings, checklist
  seo audit [url]               Crawl and audit only
  seo authority [domain]        Free authority signals (Tranco, Open PageRank, domain age, Wikidata)
  seo keywords <seed> [...]     Keyword ideas from Google Autocomplete, grouped by intent
  seo compare <rival...>        Side-by-side with competitors plus content gaps (first URL is yours if no config)
  seo lint <post.md> [...]      Quality gate for Markdown posts (exit 1 on failure)
  seo listings [url]            Where this business should be listed, ranked by fit and site reputation
                                (--type saas,ai  --industry health  --region us,in  correct the guess)
  seo visibility                Ask AI engines your buyer questions repeatedly; mention rate, share of voice, citation gap
  seo gsc [Queries.csv ...]     Search Console: quick wins, weak titles, dead pages (CSV exports or service account)
  seo logs <access.log ...>     Server logs: which crawlers came, what they were served, visits from AI assistants
  seo vet <domain ...>          Check a site before pitching or listing on it
  seo init [url]                Add config, weekly GitHub workflow and the agent skill to this repo

Options: --max-pages N   --out DIR   --no-psi   --no-external   --json   --force   --runs N   --engines a,b   --yes
Env:     PSI_API_KEY (PageSpeed), OPR_API_KEY (Open PageRank). Both free, both optional.
         Visibility: Claude needs no key where Claude Code is installed and signed in (else ANTHROPIC_API_KEY);
         PERPLEXITY_API_KEY, OPENAI_API_KEY, GEMINI_API_KEY add those engines (paid per call).
         Search Console API: GOOGLE_APPLICATION_CREDENTIALS pointing at a service account key.
Config:  seo.config.json in the current folder (created by "seo init").`;

const argv = process.argv.slice(2);
const flags = {};
const args = [];
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a.startsWith('--no-')) flags[a.slice(5)] = false;
  else if (a.startsWith('--')) flags[a.slice(2)] = argv[i + 1] && !argv[i + 1].startsWith('--') && ['max-pages', 'out', 'runs', 'engines', 'days', 'key', 'type', 'industry', 'region'].includes(a.slice(2)) ? argv[++i] : true;
  else args.push(a);
}
const [cmd, ...rest] = args;
const cfg = loadConfig();
const out = path.resolve(flags.out || cfg.outDir || 'seo');
const log = (m) => !flags.json && console.error(`  ${m}`);
const isUrl = (s) => s && /^(https?:\/\/)?[a-z0-9-]+(\.[a-z0-9-]+)+(\/|$|:)/i.test(s);
const siteArg = () => {
  const s = isUrl(rest[0]) ? rest.shift() : cfg.site;
  if (!s || s === 'https://example.com') fail('No site given. Pass a URL or set "site" in seo.config.json.');
  return s;
};
function fail(msg) {
  console.error(`Error: ${msg}`);
  process.exit(1);
}
const auditOpts = () => ({ maxPages: +(flags['max-pages'] || cfg.maxPages || 50), psi: flags.psi !== false, external: flags.external !== false, log });
function summary(a) {
  const n = (s) => a.findings.filter((f) => f.severity === s).length;
  console.log(`\n${a.host}: ${a.overall}/100 — ${n('critical')} critical, ${n('warning')} warnings, ${n('info')} notes (${a.stats.crawled} URLs crawled)`);
  for (const f of a.findings.filter((f) => f.severity === 'critical')) console.log(`  ✗ ${f.title}`);
}

const readJson = (f, d) => (fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : d);
const hostOf = (u) => bareHost(new URL(/^https?:/.test(u) ? u : 'https://' + u).hostname);
/** Append this run to seo/history.json and describe what changed since the last one. */
function track(a) {
  const f = path.join(out, 'history.json');
  const hist = readJson(f, []);
  const prev = hist.at(-1);
  const now = { date: a.generatedAt.slice(0, 10), overall: a.overall, scores: a.scores, indexable: a.stats.indexable, performance: a.psi.ok ? a.psi.performance : null, focus: a.semantics?.focus ?? null, issues: Object.fromEntries(a.findings.filter((x) => x.severity !== 'info').map((x) => [x.id, x.title])) };
  hist.push(now);
  writeOut(out, 'history.json', hist.slice(-104));
  if (!prev) return null;
  return { since: prev.date, from: prev.overall, added: Object.keys(now.issues).filter((k) => !(k in (prev.issues || {}))).map((k) => now.issues[k]), fixed: Object.keys(prev.issues || {}).filter((k) => !(k in now.issues)).map((k) => prev.issues[k]) };
}
const sitemapFromReport = () => (readJson(path.join(out, 'report.json'), {}).audit?.pages || []).filter((p) => p.html && !p.noindex).map((p) => p.url);

try {
  if (!cmd || cmd === 'help' || flags.help) console.log(HELP);
  else if (cmd === 'audit') {
    const a = await audit(siteArg(), auditOpts());
    if (flags.json) console.log(JSON.stringify(a, null, 2));
    else {
      writeOut(out, 'report.json', { audit: a });
      writeOut(out, 'REPORT.md', reportMarkdown(a));
      writeOut(out, 'TODO.md', todoMarkdown(a, { delta: track(a) }));
      writeOut(out, 'CHECKLIST.md', checklistMarkdown(a));
      writeOut(out, 'report.html', reportHtml(a));
      summary(a);
      console.log(`\nWrote ${path.relative(process.cwd(), out)}/REPORT.md, TODO.md, CHECKLIST.md, report.html`);
    }
  } else if (cmd === 'run') {
    const site = siteArg();
    const a = await audit(site, auditOpts());
    log('Checking authority signals');
    const brandFile = path.join(out, 'brand.json');
    const brand = fs.existsSync(brandFile) ? JSON.parse(fs.readFileSync(brandFile, 'utf8')) : defaultBrand(await readHome(site));
    if (!fs.existsSync(brandFile)) writeOut(out, 'brand.json', brand);
    const x = { authority: await authority(a.host, { brand: brand.name }) };
    if (cfg.keywords?.length) {
      log(`Expanding ${cfg.keywords.length} seed keywords`);
      x.keywords = await keywords(cfg.keywords);
      writeOut(out, 'KEYWORDS.md', keywordsMarkdown(x.keywords));
    }
    if (cfg.competitors?.length) {
      log(`Comparing with ${cfg.competitors.length} competitors`);
      x.compare = await compare(site, cfg.competitors);
      writeOut(out, 'COMPETITORS.md', compareMarkdown(x.compare));
    }
    log('Updating listings tracker');
    writeOut(out, 'LISTINGS.md', listingsMarkdown(await listings(out, brand, a.host)));
    writeOut(out, 'report.json', { audit: a, ...x });
    writeOut(out, 'REPORT.md', reportMarkdown(a, x));
    const delta = track(a);
    const stale = cfg.contentDir ? staleContent(path.resolve(cfg.contentDir)) : [];
    writeOut(out, 'TODO.md', todoMarkdown(a, { delta, stale }));
    writeOut(out, 'CHECKLIST.md', checklistMarkdown(a));
    writeOut(out, 'report.html', reportHtml(a, x));
    if (delta) console.log(`\nSince ${delta.since}: score ${delta.from} → ${a.overall}, ${delta.added.length} new issues, ${delta.fixed.length} resolved.`);
    summary(a);
    const skipped = [!cfg.keywords?.length && 'keywords', !cfg.competitors?.length && 'competitors'].filter(Boolean);
    if (skipped.length) console.log(`\nSkipped ${skipped.join(' and ')}: add them to seo.config.json (the agent skill fills these in for you).`);
    console.log(`\nOpen ${path.relative(process.cwd(), out)}/report.html — or start with TODO.md.`);
  } else if (cmd === 'authority') {
    const r = await authority(siteArg());
    if (flags.json) console.log(JSON.stringify(r, null, 2));
    else {
      for (const s of r.signals) console.log(`${s.name}: ${s.value}`);
      for (const n of r.notes) console.log(`note: ${n}`);
    }
  } else if (cmd === 'keywords') {
    const seeds = rest.length ? rest : cfg.keywords || [];
    if (!seeds.length) fail('Give at least one seed phrase, e.g. seo keywords "invoice software".');
    const k = await keywords(seeds.map((s) => s.toLowerCase()));
    if (flags.json) console.log(JSON.stringify(k, null, 2));
    else {
      writeOut(out, 'KEYWORDS.md', keywordsMarkdown(k));
      console.log(`${k.total} phrases: ${k.decide.length} decide, ${k.compare.length} compare, ${k.explain.length} explain, ${k.act.length} act → ${path.relative(process.cwd(), out)}/KEYWORDS.md`);
    }
  } else if (cmd === 'compare') {
    // With a configured site, every URL given is a rival; without one, the first URL is yours.
    const hasCfg = cfg.site && cfg.site !== 'https://example.com';
    const site = hasCfg ? cfg.site : siteArg();
    const rivals = rest.length ? rest : cfg.competitors || [];
    if (!rivals.length) fail('Give at least one competitor URL.');
    const c = await compare(site, rivals);
    if (flags.json) console.log(JSON.stringify(c, null, 2));
    else {
      writeOut(out, 'COMPETITORS.md', compareMarkdown(c));
      console.log(`Compared with ${c.competitors.length} sites, ${c.gapTerms.length} gap topics → ${path.relative(process.cwd(), out)}/COMPETITORS.md`);
    }
  } else if (cmd === 'lint') {
    if (!rest.length) fail('Give one or more Markdown files.');
    const siteHost = cfg.site ? bareHost(new URL(cfg.site).hostname) : '';
    const brandName = readJson(path.join(out, 'brand.json'), {}).name || '';
    const results = rest.map((f) => lintPost(f, { siteHost, maxPostsPerWeek: cfg.maxPostsPerWeek ?? 2, brand: brandName }));
    if (flags.json) console.log(JSON.stringify(results, null, 2));
    else
      for (const r of results) {
        console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${r.file}  (${r.words} words, ${r.sources} outside links, ${Math.round(r.questionShare * 100)}% question headings)`);
        for (const e of r.errors) console.log(`  ✗ ${e}`);
        for (const w of r.warnings) console.log(`  ! ${w}`);
      }
    if (results.some((r) => !r.pass)) process.exit(1);
  } else if (cmd === 'listings') {
    const brandFile = path.join(out, 'brand.json');
    const saved = readJson(brandFile, null);
    const site = isUrl(rest[0]) ? rest[0] : cfg.site && cfg.site !== 'https://example.com' ? cfg.site : saved?.url;
    if (!site) fail('No site given. Pass a URL, e.g. seo listings https://yoursite.com');
    if (saved?.url && hostOf(saved.url) !== hostOf(site)) fail(`${path.relative(process.cwd(), brandFile)} describes ${hostOf(saved.url)}, not ${hostOf(site)}. Use --out with another folder for a second business.`);
    if (!saved) log(`Reading ${hostOf(site)}`);
    const brand = applyProfile(saved || defaultBrand(await readHome(site)), flags);
    writeOut(out, 'brand.json', brand);
    const res = await listings(out, brand, hostOf(site));
    if (flags.json) console.log(JSON.stringify(res, null, 2));
    else {
      writeOut(out, 'LISTINGS.md', listingsMarkdown(res));
      console.log(`${brand.name || hostOf(site)}: ${(brand.productType || []).join(', ')}${brand.industry?.length ? ' · ' + brand.industry.join(', ') : ''}${brand.region?.length ? ' · ' + brand.region.join(', ') : ''}${brand.profileGuessed ? ' (guessed from the homepage; correct with --type, --industry, --region)' : ''}`);
      for (const d of res.picked.filter((d) => !d.profileUrl && !d.needs).slice(0, 5)) console.log(`  ${String(d.score).padStart(3)}  ${d.name}  ${d.url}`);
      for (const p of res.problems) console.log(`  ! listings-extra.json: ${p}`);
      console.log(`${res.picked.length} sites that fit, ${res.picked.filter((d) => d.status === 'live').length} live → ${path.relative(process.cwd(), out)}/LISTINGS.md`);
    }
  } else if (cmd === 'visibility') {
    const prompts = rest.length ? rest : cfg.prompts || [];
    if (!prompts.length) fail('No buyer questions. Add "prompts": ["best invoicing tool for freelancers", ...] to seo.config.json, or pass them as arguments.');
    if (!cfg.site) fail('Set "site" in seo.config.json first.');
    const b = readJson(path.join(out, 'brand.json'), {});
    const brand = { name: b.name || hostOf(cfg.site).split('.')[0], host: hostOf(cfg.site), aliases: b.aliases || [] };
    const rivals = (cfg.competitors || []).map((c, i) => ({ host: hostOf(c), name: cfg.competitorNames?.[i] || hostOf(c).split('.')[0] }));
    const runs = +(flags.runs || cfg.visibilityRuns || 3);
    const engines = typeof flags.engines === 'string' ? flags.engines.split(',') : cfg.engines;
    const p = plan({ prompts, runs, engines });
    console.error(`  ${p.calls} model calls: ${prompts.length} questions × ${runs} runs × ${p.engines.join(', ')}${p.engines.includes('claude') ? (hasClaudeCli() ? ' (Claude via your Claude Code sign-in)' : ' (Claude via API)') : ''}`);
    if (p.calls > 60 && !flags.yes) fail(`That is ${p.calls} calls. Rerun with --yes to confirm, or lower --runs.`);
    const r = await visibility({ prompts, brand, competitors: rivals, runs, engines, log });
    if (flags.json) console.log(JSON.stringify(r, null, 2));
    else {
      const hist = r.engines.length ? recordVisibility(out, r) : [];
      writeOut(out, 'visibility.json', r);
      writeOut(out, 'VISIBILITY.md', visibilityMarkdown(r, hist));
      for (const e of r.engines) console.log(`${e.engine}: named in ${Math.round(e.mentionRate * 100)}% of ${e.answers} answers, cited in ${Math.round(e.citationRate * 100)}%`);
      for (const e of r.errors) console.log(`${e.engine}: ${e.error}`);
      console.log(`→ ${path.relative(process.cwd(), out)}/VISIBILITY.md`);
    }
  } else if (cmd === 'gsc') {
    const keyFile = typeof flags.key === 'string' ? flags.key : process.env.GOOGLE_APPLICATION_CREDENTIALS;
    if (!rest.length && !keyFile) fail('Pass Search Console CSV exports (Queries.csv, Pages.csv), or set GOOGLE_APPLICATION_CREDENTIALS to a service account key that has been added to the property.');
    if (!rest.length && !cfg.site) fail('Set "site" in seo.config.json first.');
    const g = await searchConsole({ csv: rest, keyFile, property: cfg.gscProperty || (cfg.site ? `sc-domain:${hostOf(cfg.site)}` : ''), days: +(flags.days || 90), brand: readJson(path.join(out, 'brand.json'), {}).name || '', sitemapUrls: sitemapFromReport() });
    if (flags.json) console.log(JSON.stringify(g, null, 2));
    else {
      writeOut(out, 'search-console.json', g);
      writeOut(out, 'SEARCH-CONSOLE.md', gscMarkdown(g));
      console.log(`${g.striking.length} quick-win queries, ${g.lowCtr.length} weak titles, ${g.deadPages.length} dead pages → ${path.relative(process.cwd(), out)}/SEARCH-CONSOLE.md`);
    }
  } else if (cmd === 'logs') {
    if (!rest.length) fail('Give one or more access log files (Apache/Nginx combined format or JSON lines; .gz is fine).');
    const r = await analyseLogs(rest, { sitemapUrls: sitemapFromReport() });
    if (flags.json) console.log(JSON.stringify(r, null, 2));
    else {
      writeOut(out, 'CRAWLERS.md', logsMarkdown(r));
      console.log(`${r.parsed} requests, ${r.bots.length} crawlers, ${r.findings.filter((f) => f.severity === 'critical').length} critical → ${path.relative(process.cwd(), out)}/CRAWLERS.md`);
      for (const f of r.findings.filter((f) => f.severity !== 'info')) console.log(`  ✗ ${f.title}`);
    }
  } else if (cmd === 'vet') {
    if (!rest.length) fail('Give one or more domains.');
    const rs = [];
    for (const d of rest) rs.push(await vet(d));
    if (flags.json) console.log(JSON.stringify(rs, null, 2));
    else for (const r of rs) console.log(`${r.verdict.toUpperCase().padEnd(9)}${r.domain}  rank ${r.trancoRank ? '#' + r.trancoRank.toLocaleString('en-US') : r.rankChecked ? 'none' : 'not checked'}${r.openPageRank != null ? `, link score ${r.openPageRank}/10` : ''}${r.flags.length ? ' — ' + r.flags.join('; ') : ''}`);
  } else if (cmd === 'init') {
    const r = init(process.cwd(), { site: isUrl(rest[0]) ? (/^https?:/.test(rest[0]) ? rest[0] : 'https://' + rest[0]) : undefined, force: !!flags.force });
    r.wrote.forEach((l) => console.log(l));
    console.log(`\nFramework: ${r.framework} · content folder: ${r.contentDir}`);
    if (r.warning) console.log(`Warning: ${r.warning}`);
    console.log('\nNo API key is needed to use this from Claude Code: open this folder there and ask it to "do SEO for this site".\nFor the weekly GitHub run: commit these files, run `claude setup-token` and save the result as the repo secret\nCLAUDE_CODE_OAUTH_TOKEN (or use ANTHROPIC_API_KEY), and allow Actions to open pull requests. Details in the README.');
  } else fail(`Unknown command "${cmd}". Run "seo help".`);
} catch (e) {
  fail(e.message);
}
