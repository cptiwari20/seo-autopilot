import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseRobots, robotsAllowed, normUrl } from '../src/util.js';
import { parsePage } from '../src/page.js';
import { lintPost, similarity } from '../src/lint.js';

test('robots: longest rule wins, specific agent overrides *', () => {
  const r = parseRobots(`User-agent: *\nDisallow: /private\nAllow: /private/open\n\nUser-agent: GPTBot\nUser-agent: OAI-SearchBot\nDisallow: /\n\nSitemap: https://x.com/sitemap.xml`);
  assert.equal(robotsAllowed(r, 'Googlebot', '/'), true);
  assert.equal(robotsAllowed(r, 'Googlebot', '/private/x'), false);
  assert.equal(robotsAllowed(r, 'Googlebot', '/private/open/x'), true);
  assert.equal(robotsAllowed(r, 'OAI-SearchBot', '/'), false);
  assert.equal(robotsAllowed(r, 'PerplexityBot', '/'), true);
  assert.deepEqual(r.sitemaps, ['https://x.com/sitemap.xml']);
});

test('robots: wildcards and end anchor', () => {
  const r = parseRobots(`User-agent: *\nDisallow: /*.pdf$\nDisallow: /search?*q=`);
  assert.equal(robotsAllowed(r, 'x', '/a/b.pdf'), false);
  assert.equal(robotsAllowed(r, 'x', '/a/b.pdf.html'), true);
  assert.equal(robotsAllowed(r, 'x', '/search?x=1&q=2'), false);
});

test('normUrl strips hash and tracking params, rejects non-http', () => {
  assert.equal(normUrl('/a?utm_source=x&id=2#top', 'https://x.com/'), 'https://x.com/a?id=2');
  assert.equal(normUrl('mailto:a@b.c', 'https://x.com/'), null);
});

test('parsePage reads metadata, schema and detects a JS-only shell', () => {
  const p = parsePage(`<html lang="en"><head><title>Hi</title><meta name="description" content="d"><link rel="canonical" href="/x">
    <script type="application/ld+json">{"@graph":[{"@type":"Organization","name":"Acme","sameAs":["https://a"]}]}</script>
    <script type="application/ld+json">{bad</script></head><body><h1>One</h1><h2>How does it work?</h2><img src="a.png"><a href="/y#z">y</a></body></html>`, 'https://x.com/x');
  assert.equal(p.title, 'Hi');
  assert.equal(p.canonical, 'https://x.com/x');
  assert.equal(p.org.name, 'Acme');
  assert.equal(p.jsonldErrors.length, 1);
  assert.equal(p.imagesNoAlt, 1);
  assert.equal(p.questionHeadings, 1);
  assert.equal(p.links[0].url, 'https://x.com/y');
  const shell = parsePage('<html><body><div id="root"></div><script src="a.js"></script></body></html>', 'https://x.com/');
  assert.equal(shell.spaShell, true);
});

test('lint fails a thin anonymous post and flags near-duplicates', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seo-'));
  const body = 'word '.repeat(50);
  fs.writeFileSync(path.join(dir, 'a.md'), `---\ntitle: A\n---\n## Intro\n${body}`);
  const r = lintPost(path.join(dir, 'a.md'));
  assert.equal(r.pass, false);
  assert.ok(r.errors.some((e) => /author/.test(e)));
  assert.ok(r.errors.some((e) => /words/.test(e)));
  const t = 'the quick brown fox jumps over the lazy dog again and again every single day';
  assert.equal(similarity(t, t), 1);
  assert.ok(similarity(t, 'completely different sentence about invoices and payment terms for freelancers') < 0.1);
});

import { semantics } from '../src/semantic.js';
import { analyseLogs, searchConsole } from '../src/telemetry.js';
import { visibility, ENGINES } from '../src/visibility.js';

test('semantics finds near-duplicates and missing links between related pages', () => {
  const invoice = 'invoice software helps freelancers send invoices track payments and chase late clients with automatic reminders and tax reports '.repeat(12);
  const mk = (url, title, text, links = []) => ({ url, title, text, wordCount: text.split(' ').length, links: links.map((u) => ({ url: u })) });
  const pages = [
    mk('/a', 'Invoice software', invoice + 'for designers in particular who bill by project'),
    mk('/b', 'Invoice software', invoice + 'for developers in particular who bill hourly'),
    mk('/c', 'Late payments', 'late payments hurt freelancers so send invoices early chase clients with reminders and charge interest on overdue invoices '.repeat(10)),
    mk('/d', 'Gardening', 'tomatoes need sun water and compost while roses want pruning in early spring before new growth appears on the stems '.repeat(10)),
    mk('/e', 'Tax reports', 'tax reports for freelancers summarise invoices payments and expenses each quarter so filing takes minutes '.repeat(10)),
  ];
  const s = semantics(pages);
  assert.ok(s.duplicates.some((d) => d.a === '/a' && d.b === '/b'));
  assert.ok(s.linkIdeas.some((l) => l.from === '/c' || l.to === '/c'));
  assert.ok(s.focus > 0 && s.focus < 1);
});

test('logs: counts crawlers, flags refused AI search bots, counts AI referrals', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seo-'));
  const f = path.join(dir, 'access.log');
  const line = (p, st, ua, ref = '-') => `1.1.1.1 - - [10/Dec/2026:10:00:00 +0000] "GET ${p} HTTP/1.1" ${st} 10 "${ref}" "${ua}"`;
  fs.writeFileSync(f, [line('/a', 200, 'Googlebot/2.1'), line('/p', 403, 'OAI-SearchBot/1.0'), line('/x', 200, 'Chrome', 'https://chatgpt.com/'), 'junk', '{"path":"/j","status":200,"userAgent":"PerplexityBot"}'].join('\n'));
  const r = await analyseLogs([f]);
  assert.equal(r.parsed, 4);
  assert.equal(r.bots.find((b) => b.name === 'OAI-SearchBot').blocked, 1);
  assert.ok(r.findings.some((x) => x.severity === 'critical' && /OAI-SearchBot/.test(x.title)));
  assert.equal(r.referrals[0].source, 'ChatGPT');
  assert.ok(r.bots.some((b) => b.name === 'PerplexityBot'));
});

test('search console CSV: quick wins exclude brand, weak titles found', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seo-'));
  const f = path.join(dir, 'Queries.csv');
  fs.writeFileSync(f, 'Top queries,Clicks,Impressions,CTR,Position\n"invoice tool, free",3,900,0.33%,8.2\nacme,50,120,41.6%,1.0\ninvoice app,2,1500,0.13%,2.4\n');
  const g = await searchConsole({ csv: [f], brand: 'Acme' });
  assert.deepEqual(g.striking.map((q) => q.query), ['invoice tool, free']);
  assert.deepEqual(g.lowCtr.map((q) => q.query), ['invoice app']);
  assert.ok(g.brandShare > 0.8);
});

test('visibility: mention rate, share of voice and citation gap from repeated answers', async () => {
  let n = 0;
  ENGINES.fake = { label: 'Fake', available: () => true, ask: async () => (n++ % 2 ? { text: 'Try Acme or Rival.', urls: ['https://acme.com/x', 'https://blog.example/a'] } : { text: 'Rival is the usual pick.', urls: ['https://reviews.example/best', 'https://rival.com/'] }) };
  const r = await visibility({ prompts: ['best invoice tool'], runs: 4, engines: ['fake'], brand: { name: 'Acme', host: 'acme.com' }, competitors: [{ name: 'Rival', host: 'rival.com' }] });
  delete ENGINES.fake;
  const e = r.engines[0];
  assert.equal(e.answers, 4);
  assert.equal(e.mentionRate, 0.5);
  assert.equal(e.citationRate, 0.5);
  assert.deepEqual(e.citationGap.map((d) => d.domain), ['reviews.example']);
  assert.equal(e.shareOfVoice.find((v) => v.name === 'Rival').mentions, 4);
});

test('lint blocks self-ranking best-of lists and posts with nothing original', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seo-'));
  fs.writeFileSync(path.join(dir, 'b.md'), `---\ntitle: Best invoice tools\nauthor: Jane\ndate: 2026-01-01\ndescription: d\n---\n## 1. Acme\ntext\n## 2. Other\ntext\n`);
  const r = lintPost(path.join(dir, 'b.md'), { brand: 'Acme' });
  assert.ok(r.errors.some((e) => /self-promotional/.test(e)));
  assert.ok(r.errors.some((e) => /original/.test(e)));
});

test('visibility asks Claude through the Claude Code CLI when it is installed', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seo-cli-'));
  const fake = path.join(dir, 'claude');
  fs.writeFileSync(fake, `#!/bin/sh\nif [ "$1" = "--version" ]; then echo 9.9.9; exit 0; fi\necho '{"is_error":false,"result":"Acme is a solid pick.\\\\nSources:\\\\nhttps://acme.com/pricing.\\\\nhttps://reviews.example/top"}'\n`);
  fs.chmodSync(fake, 0o755);
  const { execFileSync } = await import('node:child_process');
  const out = execFileSync(process.execPath, ['--input-type=module', '-e', `
    import { visibility, hasClaudeCli } from ${JSON.stringify(path.resolve('src/visibility.js'))};
    const r = await visibility({ prompts: ['q'], runs: 2, engines: ['claude'], brand: { name: 'Acme', host: 'acme.com' } });
    console.log(JSON.stringify({ cli: hasClaudeCli(), e: r.engines[0], err: r.errors }));`], { env: { ...process.env, PATH: `${dir}:${process.env.PATH}` } });
  const { cli, e } = JSON.parse(out);
  assert.equal(cli, true);
  assert.equal(e.mentionRate, 1);
  assert.equal(e.citationRate, 1);
  assert.ok(e.citedDomains.some((d) => d.domain === 'reviews.example'));
});
