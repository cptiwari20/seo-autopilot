import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { execFile } from 'node:child_process';
import { parsePage } from '../src/page.js';
import { schemaGaps, hreflangProblems, isGenericText, isPlaceholderHref } from '../src/checks.js';
import { getJson } from '../src/util.js';
import { audit } from '../src/audit.js';
import { ipChecker, movers, searchConsole, gscMarkdown, analyseLogs } from '../src/telemetry.js';
import { verdict, measureChanges, impactMarkdown, indexStatus, indexMarkdown, trackRanks, ranksMarkdown, analyticsReport, analyticsMarkdown } from '../src/measure.js';
import { setupKey, changedUrls } from '../src/indexnow.js';
import { planIssues, createIssues } from '../src/issues.js';
import { optimize } from '../src/optimize.js';
import { createServer } from '../src/mcp.js';

const BIN = path.resolve('bin/seo.js');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'seo-new-'));
/** Run the CLI without blocking, because the test's own web server lives in this process. */
const cli = (args, { cwd, env = {}, input } = {}) => new Promise((res) => {
  const c = execFile(process.execPath, [BIN, ...args], { cwd, env: { ...process.env, ...env } }, (e, out, err) => res({ code: e ? e.code : 0, out, err }));
  if (input !== undefined) c.stdin.end(input);
});
async function site(routes, fn) {
  const posts = [];
  const s = http.createServer((q, r) => {
    let body = '';
    q.on('data', (d) => (body += d)).on('end', () => {
      if (q.method === 'POST') posts.push(JSON.parse(body));
      const x = routes[q.url.split('?')[0]];
      if (!x) return r.writeHead(404, { 'content-type': 'text/html' }).end('no');
      const v = typeof x === 'function' ? x(s.address().port) : x;
      r.writeHead(v.status || 200, { 'content-type': v.type || 'text/html', ...v.headers });
      r.end(q.method === 'HEAD' ? undefined : v.body ?? v);
    });
  });
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  try { return await fn(`http://127.0.0.1:${s.address().port}`, posts); } finally { s.closeAllConnections(); s.close(); }
}

test('schema: missing fields found, references and either/or fields respected', () => {
  assert.deepEqual(schemaGaps([{ '@type': 'Product', name: 'A' }]), ['Product: offers or review or aggregateRating']);
  assert.deepEqual(schemaGaps([{ '@type': 'Product', name: 'A', offers: {} }, { '@type': 'Product', '@id': '#p' }, { '@type': 'WebSite' }]), []);
});

test('link text and template placeholders', () => {
  assert.ok(isGenericText('Read more →') && isGenericText('Learn more...') && !isGenericText('Read more about invoices'));
  assert.ok(isPlaceholderHref('/blog/{{slug}}') && isPlaceholderHref('/blog/undefined') && isPlaceholderHref('/a/[slug]'));
  assert.ok(!isPlaceholderHref('/blog/undefined-behaviour') && !isPlaceholderHref('/nullable'));
});

test('hreflang: bad codes, missing return links and self references', () => {
  const p = (url, alts) => ({ url, status: 200, html: true, hreflang: alts.map(([lang, u]) => ({ lang, url: u })) });
  const r = hreflangProblems([p('/en', [['en-UK', '/en'], ['de', '/de']]), p('/de', [['de', '/de']]), p('/fr', [['en', '/en']])]);
  assert.equal(r.invalid.length, 1);
  assert.ok(r.noReturn.some((x) => x.startsWith('/de does not')));
  assert.deepEqual(r.noSelf, ['/fr']);
  assert.equal(r.noDefault.length, 3);
});

test('page: image size, lazy lead image, heading order', () => {
  const p = parsePage('<body><main><h2>A</h2><h4>B</h4><img src="/a.png" loading="lazy" alt="x"><img src="b.png" width="1" height="1" alt=""></main></body>', 'https://x.com/');
  assert.equal(p.imagesNoSize, 1);
  assert.equal(p.firstImageLazy, true);
  assert.equal(p.headingSkips, true);
  assert.deepEqual(p.imageUrls, ['https://x.com/a.png', 'https://x.com/b.png']);
});

const home = `<html lang="en"><head><title>Acme invoices for freelancers</title><link rel="stylesheet" href="/css/a.css"><script type="application/ld+json">{"@type":"Event","name":"Launch"}</script></head><body><main><h1>Acme</h1><img src="/big.png" alt="b"><a href="/old">Old</a><a href="/t/{{slug}}">x</a><a href="/login">Sign in</a></main></body></html>`;
const ROUTES = {
  '/': home, '/old': { status: 302, headers: { location: '/new' }, body: '' }, '/new': '<title>New page here</title><p>lorem ipsum dolor</p>', '/login': '<title>Login</title>',
  '/robots.txt': { type: 'text/plain', body: 'User-agent: *\nDisallow: /css/' }, '/big.png': { type: 'image/png', headers: { 'content-length': 400000 }, body: Buffer.alloc(400000) },
  '/sitemap.xml': (port) => ({ type: 'application/xml', body: `<urlset><url><loc>http://127.0.0.1:${port}/</loc><lastmod>2026-01-02</lastmod></url><url><loc>http://127.0.0.1:${port}/new</loc></url></urlset>` }),
  '/abcdef12.txt': { type: 'text/plain', body: 'abcdef12' }, '/indexnow': { type: 'application/json', body: '{}' },
};

test('audit reports the new checks on a live site, and the identity guard stops the wrong one', async () => {
  await site(ROUTES, async (url) => {
    const a = await audit(url, { psi: false, external: false });
    const ids = a.findings.map((f) => f.id);
    for (const id of ['temporary-redirects', 'utility-indexable', 'placeholder-links', 'robots-blocks-assets', 'lorem-ipsum', 'schema-fields', 'img-heavy', 'security-headers']) assert.ok(ids.includes(id), `missing ${id}`);
    assert.ok(!JSON.stringify(a.pages).includes('imageUrls'));
    await assert.rejects(audit(url, { psi: false, external: false, expect: 'Globex' }), /does not mention "Globex"/);
  });
});

test('CLI: --fail-under blocks, history chart appears on the second run', async () => {
  await site(ROUTES, async (url) => {
    const cwd = tmp();
    const flags = ['--no-psi', '--no-external'];
    assert.equal((await cli(['audit', url, ...flags, '--fail-under', '1'], { cwd })).code, 0);
    const r = await cli(['audit', url, ...flags, '--fail-under', '100'], { cwd });
    assert.equal(r.code, 1);
    assert.match(r.err, /below the required 100/);
    assert.match(fs.readFileSync(path.join(cwd, 'seo/report.html'), 'utf8'), /Score over time/);
  });
});

test('indexnow: nothing is sent without --yes, then only changed pages', async () => {
  await site(ROUTES, async (url, posts) => {
    const cwd = tmp();
    fs.writeFileSync(path.join(cwd, 'seo.config.json'), JSON.stringify({ site: url, indexnowKey: 'abcdef12' }));
    const env = { INDEXNOW_ENDPOINT: url + '/indexnow' };
    assert.match((await cli(['indexnow'], { cwd, env })).out, /2 pages ready/);
    assert.equal(posts.length, 0);
    assert.match((await cli(['indexnow', '--yes'], { cwd, env })).out, /2 pages sent/);
    assert.equal(posts[0].key, 'abcdef12');
    assert.equal(posts[0].urlList.length, 2);
    assert.match((await cli(['indexnow', '--yes'], { cwd, env })).out, /Nothing new/);
    fs.writeFileSync(path.join(cwd, 'seo.config.json'), JSON.stringify({ site: url, indexnowKey: 'wrongkey1' }));
    assert.match((await cli(['indexnow', '--yes', url + '/new'], { cwd, env })).err, /does not show the key/);
    assert.equal(posts.length, 1);
  });
});

test('indexnow: key file goes where the framework serves it; changed pages by lastmod', () => {
  const d = tmp();
  const { key, file } = setupKey(d, 'hugo');
  assert.equal(file, path.join('static', key + '.txt'));
  assert.equal(fs.readFileSync(path.join(d, file), 'utf8'), key);
  assert.deepEqual(changedUrls({ urls: ['a', 'b', 'c'], lastmod: { a: '2', b: '1' } }, { a: '1', b: '1' }), ['a', 'c']);
});

const row = (o) => ({ clicks: 0, impressions: 0, position: 10, ctr: 0, ...o });
test('search console: period comparison and possible gains', async () => {
  let calls = 0;
  const client = { search: async () => (calls++ ? [row({ query: 'a', page: '/p', clicks: 50, impressions: 900, position: 3 })] : [row({ query: 'a', page: '/p', clicks: 10, impressions: 800, position: 9, ctr: 0.0125 }), row({ query: 'b', page: '/q', clicks: 9, impressions: 100, position: 6, ctr: 0.09 })]) };
  const g = await searchConsole({ client, property: 'x', days: 28 });
  assert.equal(g.queryMovers.down[0].change, -40);
  assert.equal(g.pageMovers.up[0].page, '/q');
  assert.equal(g.striking[0].query, 'a');
  assert.equal(g.striking[0].gain, 38);
  assert.match(gscMarkdown(g), /Pages that moved[\s\S]*\| \/p \| 50 → 10 \| -40 \|/);
  assert.deepEqual(movers([], [], 'query'), { up: [], down: [] });
});

test('impact: verdicts are cautious; windows measured once and only when complete', async () => {
  const m = (clicks, impressions, position) => ({ clicks, impressions, position });
  assert.equal(verdict(m(0, 10, 9), m(9, 500, 2)), 'too little data');
  assert.equal(verdict(m(10, 500, 9), m(20, 700, 6)), 'better');
  assert.equal(verdict(m(20, 500, 5), m(8, 400, 8)), 'worse');
  assert.equal(verdict(m(20, 500, 5), m(10, 500, 3)), 'mixed');
  assert.equal(verdict(m(20, 500, 5), m(21, 510, 5.2)), 'no clear change');
  let calls = 0;
  const client = { search: async (_, q) => { calls++; return [row({ clicks: q.from < '2026-11-01' ? 10 : 20, impressions: 500, position: 5 })]; } };
  const changes = [{ date: '2026-11-01', url: 'https://x.com/a', note: 'New title' }];
  const today = '2026-11-20';
  assert.equal(await measureChanges({ client, property: 'x', changes, today }), 2);
  assert.equal(await measureChanges({ client, property: 'x', changes, today }), 0);
  assert.equal(calls, 8);
  assert.match(impactMarkdown(changes, today), /\| 14 \| 10 → 20 .*\+100% \| better \|[\s\S]*Next measurement: 2026-12-02/);
});

test('index status: oldest checked first, removed pages dropped, hand-request list', async () => {
  const seen = [];
  const client = { inspect: async (_, u) => { seen.push(u); return u === 'https://x/new' ? { verdict: 'NEUTRAL', coverageState: 'URL is unknown to Google' } : { verdict: 'PASS', googleCanonical: 'https://x/z', userCanonical: u }; } };
  const state = { 'https://x/a': { checked: '2026-01-01', verdict: 'PASS' }, 'https://x/gone': { checked: '2026-01-01' } };
  const r = await indexStatus({ client, property: 'sc-domain:x', urls: ['https://x/a', 'https://x/b', 'https://x/new'], state, limit: 2 });
  assert.deepEqual(seen.sort(), ['https://x/b', 'https://x/new']);
  assert.ok(!state['https://x/gone']);
  assert.equal(r.indexed, 2);
  assert.deepEqual(r.request.map((x) => x.url), ['https://x/new']);
  assert.equal(r.otherCanonical.length, 1);
  assert.match(indexMarkdown(r, 'sc-domain:x'), /inspect\?resource_id=sc-domain%3Ax/);
  await assert.rejects(indexStatus({ client: { inspect: async () => { throw new Error('denied'); } }, urls: ['u'], state: {} }), /denied/);
});

test('rank history and GA4 report', async () => {
  let h = trackRanks([], [{ query: 'A', position: 8, impressions: 5 }], [], '2026-01-01');
  h = trackRanks(h, [{ query: 'a', position: 5, impressions: 5 }], [], '2026-01-08');
  assert.match(ranksMarkdown(h), /\| a \| 5 \| ▲ 3 \| 5 \|/);
  const client = { analytics: async (_, b) => (b.dimensions.length === 2 ? [{ dims: ['chatgpt.com', '/'], nums: [4, 1] }, { dims: ['google', '/'], nums: [90, 0] }] : [{ dims: ['/pricing'], nums: [90, 0] }]) };
  const r = await analyticsReport({ client, propertyId: '1' });
  assert.equal(r.ai.length, 1);
  assert.equal(r.noConversion[0].name, '/pricing');
  assert.match(analyticsMarkdown(r), /chatgpt\.com → \/ \| 4 \| 1/);
});

test('logs: crawler addresses checked against published ranges', async () => {
  const check = ipChecker([{ ipv4Prefix: '66.249.64.0/27' }, { ipv6Prefix: '2001:4860:4801:10::/64' }]);
  assert.deepEqual(['66.249.64.5', '1.1.1.1', '2001:4860:4801:10::1', 'nonsense'].map(check), [true, false, true, false]);
  const f = path.join(tmp(), 'a.log');
  const l = (ip) => `${ip} - - [10/Dec/2026:10:00:00 +0000] "GET / HTTP/1.1" 200 10 "-" "Googlebot/2.1"`;
  fs.writeFileSync(f, [l('66.249.64.5'), l('1.1.1.1')].join('\n'));
  const r = await analyseLogs([f], { checkers: { Googlebot: check } });
  assert.deepEqual(r.verified, [{ name: 'Googlebot', real: 1, fake: 1 }]);
});

test('issues: only criticals and warnings, never one that is already open', () => {
  const f = (id, severity) => ({ id, severity, title: id, detail: '', fix: 'x', urls: [], count: 0, category: 'c' });
  const calls = [];
  const gh = (args, input) => { calls.push([args, input]); return args[0] === 'repo' ? '{"nameWithOwner":"o/r","visibility":"PUBLIC"}' : args[1] === 'list' ? JSON.stringify([{ body: 'x <!-- seo-autopilot:thin -->' }]) : 'https://github.com/o/r/issues/1\n'; };
  const plan = planIssues({ findings: [f('thin', 'warning'), f('https', 'critical'), f('note', 'info')] }, gh);
  assert.deepEqual(plan.create.map((x) => x.id), ['https']);
  assert.equal(calls.length, 2);
  createIssues(plan, 'x.com', gh);
  assert.match(calls.at(-1)[1], /<!-- seo-autopilot:https -->/);
});

test('optimize: finds shared subjects and questions a draft lacks', async () => {
  const page = (extra) => `<title>Invoices</title><main><h2>How do late fees work?</h2><p>${'late fees apply after the due date and a payment reminder helps. '.repeat(12)}${extra}</p></main>`;
  await site({ '/a': page('a'), '/b': page('b') }, async (url) => {
    const draft = path.join(tmp(), 'd.md');
    fs.writeFileSync(draft, '---\ntitle: Invoices\n---\n## What is an invoice?\nAn invoice asks for payment by a due date.');
    const r = await optimize(draft, [url + '/a', url + '/b', url + '/missing']);
    assert.ok(r.missing.some((m) => /late fees|fees/.test(m.term)));
    assert.deepEqual(r.questions, ['How do late fees work?']);
    assert.ok(r.coverage < 100);
    assert.equal(r.pages[2].error, 'HTTP 404');
  });
});

test('mcp: works with current and older clients, and cannot read outside the reports folder', async () => {
  const cwd = tmp();
  fs.mkdirSync(path.join(cwd, 'seo'));
  fs.writeFileSync(path.join(cwd, 'seo/TODO.md'), 'todo!');
  fs.writeFileSync(path.join(cwd, 'secret.md'), 'secret');
  const meta = { _meta: { 'io.modelcontextprotocol/protocolVersion': '2026-07-28' } };
  const msgs = [
    { id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } }, { method: 'notifications/initialized' },
    { id: 2, method: 'server/discover', params: meta }, { id: 3, method: 'tools/list', params: meta },
    { id: 4, method: 'tools/call', params: { name: 'read_report', arguments: { name: 'TODO.md' } } },
    { id: 5, method: 'tools/call', params: { name: 'read_report', arguments: { name: '../secret.md' } } },
    { id: 6, method: 'tools/list', params: { _meta: { 'io.modelcontextprotocol/protocolVersion': '1900-01-01' } } },
    { id: 7, method: 'nope' }, { id: 8, method: 'tools/call', params: { name: 'constructor' } },
  ];
  const { out } = await cli(['mcp'], { cwd, input: msgs.map((m) => JSON.stringify({ jsonrpc: '2.0', ...m })).join('\n') + '\n' });
  const r = Object.fromEntries(out.trim().split('\n').map((l) => JSON.parse(l)).map((m) => [m.id, m]));
  assert.equal(Object.keys(r).length, 8);
  assert.equal(r[1].result.protocolVersion, '2025-06-18');
  assert.deepEqual(r[2].result.supportedVersions, ['2026-07-28']);
  assert.ok(r[3].result.tools.length >= 8 && r[3].result.ttlMs > 0);
  assert.equal(r[4].result.content[0].text, 'todo!');
  assert.equal(r[5].result.isError, true);
  assert.equal(r[6].error.code, -32022);
  assert.equal(r[7].error.code, -32601);
  assert.equal(r[8].error.code, -32602);
  const h = createServer({ out: cwd, run: {} });
  assert.match((await h({ id: 1, method: 'tools/call', params: { name: 'latest_audit' } })).result.content[0].text, /No audit yet/);
});

test('a domain that forwards elsewhere is reported; JSON is read whatever its content type', async () => {
  await site({ '/': '<title>Real site</title>', '/ips.json': { type: 'application/octet-stream', body: '{"prefixes":[1]}' } }, async (url) => {
    assert.deepEqual((await getJson(url + '/ips.json')).data.prefixes, [1]);
    const s = http.createServer((q, r) => r.writeHead(301, { location: url + '/' }).end());
    await new Promise((r) => s.listen(0, 'localhost', r));
    try {
      const a = await audit(`http://localhost:${s.address().port}`, { psi: false, external: false });
      assert.equal(a.host, '127.0.0.1');
      assert.ok(a.findings.some((f) => f.id === 'site-forwards'));
    } finally { s.closeAllConnections(); s.close(); }
  });
});
