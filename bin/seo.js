#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { audit } from '../src/audit.js';
import { authority, keywords, compare } from '../src/research.js';
import { lintPost } from '../src/lint.js';
import { listings, listingsMarkdown, defaultBrand } from '../src/listings.js';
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
  seo listings                  Directory and review-site tracker built from seo/brand.json
  seo init [url]                Add config, weekly GitHub workflow and the agent skill to this repo

Options: --max-pages N   --out DIR   --no-psi   --no-external   --json   --force
Env:     PSI_API_KEY (PageSpeed), OPR_API_KEY (Open PageRank). Both free, both optional.
Config:  seo.config.json in the current folder (created by "seo init").`;

const argv = process.argv.slice(2);
const flags = {};
const args = [];
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a.startsWith('--no-')) flags[a.slice(5)] = false;
  else if (a.startsWith('--')) flags[a.slice(2)] = argv[i + 1] && !argv[i + 1].startsWith('--') && ['max-pages', 'out'].includes(a.slice(2)) ? argv[++i] : true;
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

try {
  if (!cmd || cmd === 'help' || flags.help) console.log(HELP);
  else if (cmd === 'audit') {
    const a = await audit(siteArg(), auditOpts());
    if (flags.json) console.log(JSON.stringify(a, null, 2));
    else {
      writeOut(out, 'report.json', { audit: a });
      writeOut(out, 'REPORT.md', reportMarkdown(a));
      writeOut(out, 'TODO.md', todoMarkdown(a));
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
    const brand = fs.existsSync(brandFile) ? JSON.parse(fs.readFileSync(brandFile, 'utf8')) : defaultBrand(a);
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
    writeOut(out, 'TODO.md', todoMarkdown(a));
    writeOut(out, 'CHECKLIST.md', checklistMarkdown(a));
    writeOut(out, 'report.html', reportHtml(a, x));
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
    const results = rest.map((f) => lintPost(f, { siteHost, maxPostsPerWeek: cfg.maxPostsPerWeek ?? 2 }));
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
    if (!fs.existsSync(brandFile)) fail(`No ${path.relative(process.cwd(), brandFile)} yet. Run "seo run" first.`);
    const res = await listings(out, JSON.parse(fs.readFileSync(brandFile, 'utf8')), cfg.site ? bareHost(new URL(cfg.site).hostname) : '');
    writeOut(out, 'LISTINGS.md', listingsMarkdown(res));
    console.log(`${res.picked.length} directories, ${res.picked.filter((d) => d.status === 'live').length} live → ${path.relative(process.cwd(), out)}/LISTINGS.md`);
  } else if (cmd === 'init') {
    const r = init(process.cwd(), { site: isUrl(rest[0]) ? (/^https?:/.test(rest[0]) ? rest[0] : 'https://' + rest[0]) : undefined, force: !!flags.force });
    r.wrote.forEach((l) => console.log(l));
    console.log(`\nFramework: ${r.framework} · content folder: ${r.contentDir}`);
    if (r.warning) console.log(`Warning: ${r.warning}`);
    console.log('\nNext: commit these files, add the ANTHROPIC_API_KEY secret to the repo, and allow Actions to open pull requests\n(Settings → Actions → General → Workflow permissions). Details in the README.');
  } else fail(`Unknown command "${cmd}". Run "seo help".`);
} catch (e) {
  fail(e.message);
}
