#!/usr/bin/env node
import * as grow from '../src/grow.js';
import fs from 'node:fs';
import path from 'node:path';
import { audit } from '../src/audit.js';
import { authority, keywords, compare, vet } from '../src/research.js';
import { lintPost, staleContent } from '../src/lint.js';
import { analyseLogs, loadIpCheckers, logsMarkdown, searchConsole, gscMarkdown } from '../src/telemetry.js';
import { visibility, visibilityMarkdown, recordVisibility, plan, hasClaudeCli } from '../src/visibility.js';
import { listings, listingsMarkdown, defaultBrand, readHome, applyProfile } from '../src/listings.js';
import { reportMarkdown, todoMarkdown, checklistMarkdown, keywordsMarkdown, compareMarkdown, reportHtml } from '../src/report.js';
import { chooseSites, openBrowser, runSite, recordSubmission, loadContact, saveContact, answersFile, read } from '../src/submit.js';
import { planForm, problems, PERSONAL } from '../src/form.js';
import { check, checkMarkdown, guide, parseCapture, readCaptures, toProperty } from '../src/check.js';
import { init, detect } from '../src/init.js';
import { googleClient, isoDay } from '../src/google.js';
import { indexStatus, indexMarkdown, measureChanges, impactMarkdown, trackRanks, ranksMarkdown, analyticsReport, analyticsMarkdown } from '../src/measure.js';
import { setupKey, changedUrls, keyIsLive, submitUrls } from '../src/indexnow.js';
import { planIssues, createIssues } from '../src/issues.js';
import { optimize, optimizeMarkdown } from '../src/optimize.js';
import { teardown, teardownMarkdown } from '../src/teardown.js';
import { serve } from '../src/mcp.js';
import { loadConfig, writeOut, bareHost, get, parseRobots, loadSitemaps, normalizeSite } from '../src/util.js';

const HELP = `seo-autopilot — one command to check everything that decides whether a site can rank.

  seo run [url]                 Everything at once: audit, authority, keywords, competitors, listings, checklist
  seo audit [url]               Crawl and audit only
  seo authority [domain]        Free authority signals (Tranco, Open PageRank, domain age, Wikidata)
  seo keywords <seed> [...]     Keyword ideas from Google Autocomplete, grouped by intent
  seo compare <rival...>        Side-by-side with competitors plus content gaps (first URL is yours if no config)
  seo teardown <rival>          How one rival gets found: kinds of page, schema, AI files, and what you have no answer to
                                (--site <url> when there is no config)
  seo lint <post.md> [...]      Quality gate for Markdown posts (exit 1 on failure)
  seo listings [url]            Where this business should be listed, ranked by fit and site reputation
                                (--type saas,ai  --industry health  --region us,in  correct the guess)
  seo submit [site ...]         Fill listing forms in a browser; you review and confirm each one before it is sent
                                (--read prints the form and draft answers without filling anything)
  seo visibility                Ask AI engines your buyer questions repeatedly; mention rate, share of voice, citation gap
  seo gsc [Queries.csv ...]     Search Console: quick wins, weak titles, dead pages (CSV exports or service account)
  seo grow                      Several sites towards a traffic goal: daily numbers, a test for every change, and what
                                works so far (--read after saving, --daily for a short check,
                                --add <url> "what" --type title  starts a test)
  seo check [domain ...]        Search Console without an API key: prints the pages to open and read-only scripts to run
                                in a signed-in browser. Then "seo check --read" turns the results into a fix list
  seo logs <access.log ...>     Server logs: which crawlers came, what they were served, visits from AI assistants
  seo index                     Which pages Google has indexed, why not, and which to request by hand (service account)
  seo impact                    Did each change work? Before and after at 7, 14, 28 and 56 days (service account)
                                (--add <url> "what changed" [--date YYYY-MM-DD]  records one that went live)
  seo ga4                       Traffic and key events by channel, search landing page and AI assistant (service account)
  seo optimize <page> <rival..> What pages that already rank cover and yours does not (URL or .md draft)
  seo indexnow [url ...]        Tell Bing, Yandex and others which pages changed (--setup first; --yes to send)
  seo issues                    Open one GitHub issue per finding (lists them; --yes to create)
  seo mcp                       MCP server, so Claude, ChatGPT or Cursor can read the reports
  seo vet <domain ...>          Check a site before pitching or listing on it
  seo init [url]                Add config, weekly GitHub workflow and the agent skill to this repo

Options: --max-pages N   --out DIR   --no-psi   --no-external   --json   --force   --runs N   --engines a,b   --yes
         --fail-under N (audit, run: exit 1 below this score)   --verify (logs: check crawler addresses)
Env:     PSI_API_KEY (PageSpeed), OPR_API_KEY (Open PageRank). Both free, both optional.
         Visibility: Claude needs no key where Claude Code is installed and signed in (else ANTHROPIC_API_KEY);
         PERPLEXITY_API_KEY, OPENAI_API_KEY, GEMINI_API_KEY add those engines (paid per call).
         KEYWORDS_EVERYWHERE_API_KEY adds search volumes (paid credits, up to 100 per run).
         Search Console, index, impact, ga4: GOOGLE_APPLICATION_CREDENTIALS pointing at a service account key.
Config:  seo.config.json in the current folder (created by "seo init").`;

const argv = process.argv.slice(2);
const flags = {};
const args = [];
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a.startsWith('--no-')) flags[a.slice(5)] = false;
  else if (a.startsWith('--')) flags[a.slice(2)] = argv[i + 1] && !argv[i + 1].startsWith('--') && ['max-pages', 'out', 'runs', 'engines', 'days', 'key', 'type', 'industry', 'region', 'fail-under', 'limit', 'date', 'why', 'site'].includes(a.slice(2)) ? argv[++i] : true;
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
const auditOpts = () => ({ maxPages: +(flags['max-pages'] || cfg.maxPages || 50), psi: flags.psi !== false, external: flags.external !== false, expect: cfg.expect, log });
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
const history = () => readJson(path.join(out, 'history.json'), []);
const rel = (f) => path.join(path.relative(process.cwd(), out), f);
/** Exit 1 when the score is below --fail-under, so a pipeline can block on it. */
function gate(a) {
  if (flags['fail-under'] === undefined) return;
  const min = Number(flags['fail-under']);
  if (!Number.isFinite(min)) fail('--fail-under needs a number, e.g. --fail-under 80.');
  if (a.overall < min) fail(`Score ${a.overall} is below the required ${min}.`);
}
async function google() {
  const keyFile = typeof flags.key === 'string' ? flags.key : process.env.GOOGLE_APPLICATION_CREDENTIALS;
  if (!keyFile) fail('Set GOOGLE_APPLICATION_CREDENTIALS to a Google service account key file (or pass --key FILE). See "Search Console" in the README.');
  if (!cfg.site) fail('Set "site" in seo.config.json first.');
  return { client: await googleClient(keyFile), property: cfg.gscProperty || `sc-domain:${hostOf(cfg.site)}` };
}
async function liveSitemap(site) {
  const home = await get(normalizeSite(site));
  if (home.status !== 200) fail(`Could not load ${site} (${home.error || 'HTTP ' + home.status}).`);
  const origin = new URL(home.finalUrl).origin;
  const robots = parseRobots((await get(origin + '/robots.txt')).body || '');
  return { origin, ...(await loadSitemaps(robots.sitemaps.length ? robots.sitemaps : [origin + '/sitemap.xml'])) };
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
      writeOut(out, 'report.html', reportHtml(a, { history: history() }));
      summary(a);
      console.log(`\nWrote ${path.relative(process.cwd(), out)}/REPORT.md, TODO.md, CHECKLIST.md, report.html`);
    }
    gate(a);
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
    writeOut(out, 'report.html', reportHtml(a, { ...x, history: history() }));
    if (delta) console.log(`\nSince ${delta.since}: score ${delta.from} → ${a.overall}, ${delta.added.length} new issues, ${delta.fixed.length} resolved.`);
    summary(a);
    const skipped = [!cfg.keywords?.length && 'keywords', !cfg.competitors?.length && 'competitors'].filter(Boolean);
    if (skipped.length) console.log(`\nSkipped ${skipped.join(' and ')}: add them to seo.config.json (the agent skill fills these in for you).`);
    console.log(`\nOpen ${path.relative(process.cwd(), out)}/report.html — or start with TODO.md.`);
    gate(a);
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
  } else if (cmd === 'teardown') {
    const site = (typeof flags.site === 'string' && flags.site) || (cfg.site !== 'https://example.com' && cfg.site);
    if (!site || !rest.length) fail('Usage: seo teardown <rival> [--site <your site>]');
    for (const rival of rest) {
      const t = await teardown(site, rival);
      if (flags.json) { console.log(JSON.stringify(t, null, 2)); continue; }
      const name = `TEARDOWN-${t.rival.host}.md`;
      writeOut(out, name, teardownMarkdown(t));
      console.log(`${t.rival.host}: ${t.rival.total} pages, ${t.kinds.reduce((n, k) => n + k.missing.length, 0)} with no match on ${t.me.host} → ${path.relative(process.cwd(), out)}/${name}`);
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
  } else if (cmd === 'submit') {
    const brandFile = path.join(out, 'brand.json');
    const brand = readJson(brandFile, null);
    if (!brand) fail('No company details yet. Run "seo listings <your site>" first.');
    const { picked } = await listings(out, brand, brand.url ? hostOf(brand.url) : '');
    const sites = chooseSites(rest, picked);
    if (!sites.length) fail('Nothing left to submit in the listing plan.');
    if (flags.read) {
      const ctx = await openBrowser({ headless: true });
      const forms = [];
      try {
        for (const site of sites) {
          const page = await ctx.newPage();
          await page.goto(site.url, { waitUntil: 'domcontentloaded', timeout: 45000 });
          await page.waitForTimeout(2500);
          const f = await read(page);
          const p = planForm(f.fields, brand, { contact: loadContact(), answers: readJson(answersFile(out, site.name), {}) });
          forms.push({
            site: site.name, url: f.url, answersFile: path.relative(process.cwd(), answersFile(out, site.name)), button: f.button?.label || null, captcha: f.captcha, signInNeeded: f.login, blocked: f.blocked, needed: problems(p),
            // Personal details are reported as present, not printed.
            fields: p.map(({ label, type, required, maxLength, options, value, kind, note, hint }) => ({ label, type, required, maxLength, options: options?.map((o) => o.label), value: PERSONAL.includes(kind) && value ? '(saved)' : value, note, hint })),
          });
          await page.close();
        }
      } finally {
        await ctx.close();
      }
      console.log(JSON.stringify(forms, null, 2));
    } else {
      const ctx = await openBrowser();
      const contact = loadContact();
      const remember = (kind, value) => {
        if (PERSONAL.includes(kind)) saveContact(Object.assign(contact, { [kind]: value }));
        else if (!brand[kind]) writeOut(out, 'brand.json', Object.assign(brand, { [kind]: value }));
      };
      const tally = [];
      try {
        for (const site of sites) {
          if (site.done && !flags.again) {
            tally.push([site.name, 'already done (use --again to send it once more)']);
            continue;
          }
          const r = await runSite(ctx, site, { brand, contact, answers: readJson(answersFile(out, site.name), {}), remember, log });
          if (r === 'submitted' || r === 'unsure') recordSubmission(out, site, r === 'submitted' ? 'submitted' : 'check');
          tally.push([site.name, { submitted: 'submitted', skipped: 'skipped', stopped: 'window closed, not submitted', unsure: 'button pressed, result unknown: check the site' }[r]]);
          if (r === 'stopped' || r === 'unsure') break;
        }
      } finally {
        await ctx.close().catch(() => {});
      }
      writeOut(out, 'LISTINGS.md', listingsMarkdown(await listings(out, brand, brand.url ? hostOf(brand.url) : '')));
      for (const [n, r] of tally) console.log(`${n}: ${r}`);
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
      const { queryRows, ...saved } = g;
      writeOut(out, 'search-console.json', saved);
      let ranks = readJson(path.join(out, 'rankings.json'), []);
      if (queryRows.length) writeOut(out, 'rankings.json', (ranks = trackRanks(ranks, queryRows, cfg.trackKeywords || cfg.keywords || [])));
      writeOut(out, 'SEARCH-CONSOLE.md', gscMarkdown(g) + ranksMarkdown(ranks));
      console.log(`${g.striking.length} quick-win queries, ${g.lowCtr.length} weak titles, ${g.deadPages.length} dead pages → ${path.relative(process.cwd(), out)}/SEARCH-CONSOLE.md`);
    }
  } else if (cmd === 'grow') {
    const p = grow.open(flags.out ? out : process.cwd());
    if (flags.add) {
      const [url, what] = rest;
      if (!url || !what) fail('Use: seo grow --add <url> "what changed" --type title [--date YYYY-MM-DD] [--why "reason"]');
      const t = grow.addTest(p, { url, what, type: flags.type, why: typeof flags.why === 'string' ? flags.why : '', ...(flags.date ? { date: flags.date } : {}) });
      grow.save(p);
      console.log(`${t.id}: watching ${t.url} from ${t.date}. First result in 17 days.`);
    } else if (flags.read) {
      const { read, problems } = grow.ingest(p);
      grow.save(p);
      fs.writeFileSync(path.join(p.dir, 'GROWTH.md'), grow.growthMarkdown(p));
      console.log(`Read ${read.length} of ${p.sites.length} sites → GROWTH.md`);
      for (const x of problems) console.log(`  ! ${x}`);
      if (!read.length) process.exitCode = 1;
    } else {
      fs.mkdirSync(path.join(p.dir, 'capture'), { recursive: true });
      console.log(grow.guide({ ...p, full: !flags.daily }));
    }
  } else if (cmd === 'check') {
    const dir = path.join(out, 'gsc');
    if (!flags.read) {
      const own = cfg.site && cfg.site !== 'https://example.com' ? [cfg.gscProperty || hostOf(cfg.site)] : [];
      console.log(guide(rest.length ? rest : own).replaceAll('<out>', path.relative(process.cwd(), out) || '.'));
    } else {
      const wanted = rest.map(toProperty);
      const saved = readCaptures(dir).filter((c) => !wanted.length || wanted.includes(toProperty(c.raw.property || '')));
      if (!saved.length) fail(`Nothing saved in ${path.relative(process.cwd(), dir)}. Run "seo check <domain>" first and follow its steps.`);
      const results = [];
      const failed = [];
      for (const { file, raw } of saved) {
        try {
          log(`Checking ${raw.property}`);
          const host = hostOf(String(raw.property).replace(/^sc-domain:/, ''));
          const map = await loadSitemaps([`https://${host}/sitemap.xml`, ...parseCapture(raw).sitemaps.map((s) => s[0]).filter((u) => /^https?:/.test(u))]);
          const r = await check(raw, { sitemapUrls: map.urls, brand: [readJson(path.join(out, 'brand.json'), {}).name], log });
          results.push(r);
          if (!flags.json) {
            const name = `CHECK-${file.replace(/\.json$/, '')}.md`;
            writeOut(out, name, checkMarkdown(r));
            const n = (a) => r.urls.filter((u) => u.action === a).length;
            console.log(`${r.property}: ${r.indexed ?? '?'} indexed, ${r.notIndexed ?? '?'} not (${n('fix')} to fix, ${n('link')} need links, ${n('improve')} to improve, ${n('decide')} to decide), ${r.missing.length} searches with no page → ${path.relative(process.cwd(), out)}/${name}`);
          }
        } catch (e) {
          failed.push(`${file}: ${e.message}`);
        }
      }
      if (flags.json) console.log(JSON.stringify(results, null, 2));
      else writeOut(out, 'check.json', results);
      if (failed.length) fail(failed.join('\n       '));
    }
  } else if (cmd === 'logs') {
    if (!rest.length) fail('Give one or more access log files (Apache/Nginx combined format or JSON lines; .gz is fine).');
    const r = await analyseLogs(rest, { sitemapUrls: sitemapFromReport(), checkers: flags.verify ? await loadIpCheckers() : {} });
    if (flags.json) console.log(JSON.stringify(r, null, 2));
    else {
      writeOut(out, 'CRAWLERS.md', logsMarkdown(r));
      console.log(`${r.parsed} requests, ${r.bots.length} crawlers, ${r.findings.filter((f) => f.severity === 'critical').length} critical → ${path.relative(process.cwd(), out)}/CRAWLERS.md`);
      for (const f of r.findings.filter((f) => f.severity !== 'info')) console.log(`  ✗ ${f.title}`);
    }
  } else if (cmd === 'index') {
    const g = await google();
    const { urls } = await liveSitemap(cfg.site);
    if (!urls.length) fail('No sitemap URLs found to inspect.');
    const state = readJson(path.join(out, 'index-status.json'), {});
    const r = await indexStatus({ ...g, urls, state, limit: +(flags.limit || 50) });
    writeOut(out, 'index-status.json', state);
    writeOut(out, 'INDEXING.md', indexMarkdown(r, g.property));
    if (flags.json) console.log(JSON.stringify(r, null, 2));
    else console.log(`${r.indexed} of ${r.known} inspected pages indexed, ${r.request.length} to request by hand → ${rel('INDEXING.md')}`);
  } else if (cmd === 'impact') {
    const file = path.join(out, 'changes.json');
    const changes = readJson(file, []);
    if (flags.add) {
      const [url, ...note] = rest;
      if (!/^https?:\/\//.test(url || '') || !note.length) fail('Usage: seo impact --add https://yoursite.com/page "what changed"');
      const date = flags.date || isoDay(Date.now());
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date)) || date > isoDay(Date.now())) fail('--date must be a past day written as YYYY-MM-DD.');
      if (changes.some((c) => c.date === date && c.url === url && c.note === note.join(' '))) fail('That change is already recorded.');
      changes.push({ date, url, note: note.join(' ') });
      writeOut(out, 'changes.json', changes);
      writeOut(out, 'IMPACT.md', impactMarkdown(changes));
      console.log(`Recorded for ${date}. The first result is ready 10 days after that → ${rel('IMPACT.md')}`);
    } else {
      if (!changes.length) fail('No changes recorded yet. Record one with: seo impact --add <url> "what changed"');
      const n = await measureChanges({ ...(await google()), changes });
      writeOut(out, 'changes.json', changes);
      writeOut(out, 'IMPACT.md', impactMarkdown(changes));
      console.log(`${changes.length} changes, ${n} new measurements → ${rel('IMPACT.md')}`);
    }
  } else if (cmd === 'ga4') {
    if (!cfg.ga4Property) fail('Set "ga4Property" in seo.config.json to the numeric property ID (GA4 → Admin → Property details).');
    const { client } = await google();
    const r = await analyticsReport({ client, propertyId: String(cfg.ga4Property).replace(/^properties\//, ''), days: +(flags.days || 28) });
    if (flags.json) console.log(JSON.stringify(r, null, 2));
    else {
      writeOut(out, 'ANALYTICS.md', analyticsMarkdown(r));
      console.log(`${r.channels.reduce((n, c) => n + c.sessions, 0)} sessions, ${r.ai.reduce((n, c) => n + c.sessions, 0)} from AI assistants, ${r.noConversion.length} search pages that never convert → ${rel('ANALYTICS.md')}`);
    }
  } else if (cmd === 'optimize') {
    if (rest.length < 2) fail('Usage: seo optimize <your page or draft.md> <page that ranks> [more pages]');
    const r = await optimize(rest[0], rest.slice(1));
    if (flags.json) console.log(JSON.stringify(r, null, 2));
    else {
      writeOut(out, 'OPTIMIZE.md', optimizeMarkdown(r));
      console.log(`Covers ${r.coverage}% of shared subjects, ${r.missing.length} missing, ${r.questions.length} unanswered questions → ${rel('OPTIMIZE.md')}`);
    }
  } else if (cmd === 'indexnow') {
    if (flags.setup) {
      if (cfg.indexnowKey) fail(`A key is already set (${cfg.indexnowKey}). Remove "indexnowKey" from seo.config.json to make a new one.`);
      if (!fs.existsSync('seo.config.json')) fail('Run "seo init <url>" first.');
      const { key, file } = setupKey(process.cwd(), detect(process.cwd()).framework);
      fs.writeFileSync('seo.config.json', JSON.stringify({ ...cfg, indexnowKey: key }, null, 2) + '\n');
      console.log(`Created ${file}. Deploy it so it opens at the root of your site, then run "seo indexnow".`);
    } else {
      if (!cfg.site) fail('Set "site" in seo.config.json first.');
      if (!cfg.indexnowKey) fail('No key yet. Run "seo indexnow --setup", deploy the file it creates, then try again.');
      const sent = readJson(path.join(out, 'indexnow.json'), {});
      const map = await liveSitemap(cfg.site);
      const urls = rest.length ? rest : changedUrls(map, sent);
      if (!urls.length) console.log('Nothing new or changed since the last submission.');
      else {
        if (!(await keyIsLive(map.origin, cfg.indexnowKey))) fail(`${map.origin}/${cfg.indexnowKey}.txt does not show the key. Deploy the key file first.`);
        if (!flags.yes) {
          for (const u of urls.slice(0, 20)) console.log(`  ${u}`);
          console.log(`${urls.length} pages ready. Add --yes to send them.`);
        } else {
          const r = await submitUrls({ origin: map.origin, key: cfg.indexnowKey, urls });
          if (!r.ok) fail(`IndexNow: ${r.message}`);
          for (const u of r.urls) sent[u] = map.lastmod[u] || isoDay(Date.now());
          writeOut(out, 'indexnow.json', sent);
          console.log(`${r.count} pages sent: ${r.message}. Bing, Yandex, Seznam and Naver share it; Google does not use IndexNow.`);
        }
      }
    }
  } else if (cmd === 'issues') {
    const a = readJson(path.join(out, 'report.json'), {}).audit;
    if (!a) fail('No audit yet. Run "seo run" first.');
    const plan = planIssues(a);
    for (const f of plan.create) console.log(`  ${f.severity.padEnd(8)} ${f.title}`);
    if (!plan.create.length) console.log(`Nothing to open: ${plan.existing} findings already have an issue in ${plan.repo}.`);
    else if (!flags.yes) console.log(`${plan.create.length} issues would be opened in ${plan.repo} (${plan.visibility.toLowerCase()}), ${plan.existing} already open. Add --yes to create them.`);
    else for (const u of createIssues(plan, a.host)) console.log(u);
  } else if (cmd === 'mcp') {
    await serve({ out, run: { audit, keywords, authority, optimize } });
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
