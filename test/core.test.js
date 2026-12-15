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
