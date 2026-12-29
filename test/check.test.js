import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { SCRIPTS, steps, guide, fileName, toProperty, decode, parseCapture, reasonInfo, diagnose, coverage, groupQueries, noVitals, checkMarkdown } from '../src/check.js';
import { init } from '../src/init.js';

const capture = {
  property: 'sc-domain:example.com',
  queries: ['#for sc-domain:example.com\ninvoice app|1|40|2.5%|6.1\nhow to invoice|now|3|1,240|0.2%|12.4', 'odd‽ query|0|7|0%|80.0'],
  pages: ['#for sc-domain:example.com\nhttps://example.com/a‽x≡1⁊y≡2|4|900|0.4%|9.0'],
  indexing: ['#for sc-domain:example.com\n#count 1.2K|9\n#reason Page with redirect|1\nhttp://example.com/', 'https://example.com/late\n#reason Server error (5xx)|1\n#unread'],
  sitemaps: ['#for sc-domain:example.com\n#empty'],
  overview: ['#for sc-domain:example.com\nCore Web Vitals\nMobile\nNo data\nHTTPS\n3'],
};
const page = (over = {}) => ({ status: 200, chain: [], finalUrl: 'https://example.com/p', headers: { 'content-type': 'text/html' }, body: '<title>P</title><p>Some words here</p>', ...over });

test('scripts parse as JavaScript and only read', () => {
  for (const [k, s] of Object.entries(SCRIPTS)) {
    assert.doesNotThrow(() => new vm.Script(`(async()=>{${s}})`), k);
    assert.doesNotMatch(s, /fetch\(|XMLHttp|submit|\.value\s*=[^=]/i, k);
  }
});

test('packed text survives the browser and decodes to what the page showed', () => {
  const helpers = SCRIPTS.table.split('\n').filter((l) => /^const (safe|pack)=/.test(l)).join('\n');
  const lines = ['https://example.com/?a=1&b=2;c', ...Array.from({ length: 80 }, (_, i) => `row number ${i}|1|2|3%|4`)];
  const chunks = vm.runInNewContext(`${helpers};pack(${JSON.stringify(lines)})`);
  assert.ok(chunks.length > 1 && chunks.every((c) => c.length <= 1000 && !/[?=&;]/.test(c)));
  assert.deepEqual(decode([...chunks]), lines);
});

test('steps and guide name the property and every report', () => {
  assert.equal(toProperty('www.Example.com'), 'sc-domain:example.com');
  assert.equal(toProperty('https://example.com/'), 'https://example.com/');
  assert.equal(fileName('https://example.com/blog/'), 'example.com_blog.json');
  assert.equal(steps('example.com').length, 5);
  assert.ok(steps('example.com').every((s) => s.url.includes('sc-domain%3Aexample.com') && SCRIPTS[s.script]));
  assert.match(guide(['example.com']), /seo check --read/);
  assert.match(guide([]), /list the properties/);
});

test('parseCapture reads numbers, pipes in queries, and reasons', () => {
  const c = parseCapture(capture);
  assert.deepEqual(c.queries[0], { query: 'how to invoice|now', clicks: 3, impressions: 1240, ctr: 0.002, position: 12.4 });
  assert.equal(c.pages[0].page, 'https://example.com/a?x=1&y=2');
  assert.equal(c.indexed, 1200);
  assert.deepEqual(c.reasons.map((r) => r.urls.length), [2, 0]);
  assert.deepEqual(c.sitemaps, []);
  assert.deepEqual(c.missingReports, []);
  assert.deepEqual(parseCapture({ ...capture, pages: undefined }).missingReports, ['pages']);
});

test('parseCapture refuses a report read from another property', () => {
  assert.throws(() => parseCapture({ ...capture, pages: ['#for sc-domain:other.com\n#empty'] }), /read from sc-domain:other\.com/);
});

test('reasons map to the right advice', () => {
  for (const [name, id] of [['Page with redirect', 'redirect'], ['Redirect error', 'redirect-error'], ['Soft 404', 'soft-404'], ['Not found (404)', '404'], ['Server error (5xx)', '5xx'], ['Blocked by robots.txt', 'robots'], ['Excluded by ‘noindex’ tag', 'noindex'], ['Duplicate, Google chose different canonical than user', 'canonical'], ['Crawled - currently not indexed', 'crawled'], ['Discovered - currently not indexed', 'discovered'], ['Blocked due to access forbidden (403)', '4xx'], ['Something new', 'other']]) assert.equal(reasonInfo(name).id, id, name);
});

test('diagnose judges a page by what it does today', () => {
  const at = 'https://example.com/p';
  const act = (reason, r) => diagnose(reason, at, page(r)).action;
  assert.equal(act('Server error (5xx)', { status: 503 }), 'fix');
  assert.equal(act('Server error (5xx)', { status: 404 }), 'leave');
  assert.equal(act('Server error (5xx)', {}), 'recheck');
  assert.equal(act('Discovered - currently not indexed', {}), 'link');
  assert.equal(act('Crawled - currently not indexed', {}), 'improve');
  assert.equal(act('Crawled - currently not indexed', { headers: { 'content-type': 'text/css' } }), 'leave');
  assert.equal(act('Crawled - currently not indexed', { headers: { 'content-type': 'text/html', 'x-robots-tag': 'noindex' } }), 'decide');
  assert.equal(act('Duplicate', { body: '<link rel="canonical" href="https://www.example.com/p">' }), 'decide');
  const hop = [{ url: at, status: 307 }];
  assert.match(diagnose('Page with redirect', at, page({ chain: hop, finalUrl: 'https://example.com/login' })).why, /login/);
  assert.match(diagnose('Page with redirect', at, page({ chain: hop, finalUrl: 'https://example.com/' })).why, /soft 404/);
  assert.equal(act('Page with redirect', { chain: hop, finalUrl: 'https://example.com/new' }), 'leave');
  assert.match(diagnose('Page with redirect', at, page({ chain: hop, finalUrl: 'https://other.org/' })).why, /another site/);
  assert.equal(act('Page with redirect', { chain: [...hop, ...hop], finalUrl: 'https://example.com/new' }), 'fix');
});

test('coverage groups wording, drops the brand, and splits missing from weak', () => {
  const q = (query, impressions, position = 20, clicks = 0) => ({ query, impressions, position, clicks, ctr: 0 });
  assert.equal(groupQueries([q('find clients for staffing agency', 9), q('how to find clients for a staffing agency', 5), q('llm hosting', 3)]).length, 2);
  const r = coverage([q('example login', 500, 1), q('linkedin growth hacks', 90, 70), q('linkedin growth hack', 40, 72), q('invoice template free', 60, 12), q('rare thing', 2)], [{ url: 'https://example.com/invoice-template', text: 'Free invoice template' }], { brand: ['example'] });
  assert.deepEqual(r.missing.map((x) => [x.query, x.impressions]), [['linkedin growth hacks', 130]]);
  assert.deepEqual(r.weak.map((x) => x.page), ['https://example.com/invoice-template']);
});

test('vitals: the HTTPS card is not mistaken for speed data', () => {
  assert.equal(noVitals(['Core Web Vitals', 'Mobile', 'No data', 'HTTPS', '3']), true);
  assert.equal(noVitals(['Core Web Vitals', 'Mobile', '12', 'HTTPS', 'No data']), false);
});

test('report lists what was not read', () => {
  const md = checkMarkdown({ property: 'sc-domain:example.com', indexed: 3, notIndexed: 1, missingReports: ['pages'], stopped: false, notChecked: 0, reasons: [], urls: [{ url: 'https://example.com/x', action: 'link', why: 'is live' }], missing: [], weak: [], sitemaps: [], noFieldVitals: true });
  assert.match(md, /Not read: pages\./);
  assert.match(md, /### Add internal links \(1\)/);
  assert.match(md, /None submitted/);
});

test('init installs both skills', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seo-init-'));
  init(dir, { site: 'https://example.com' });
  for (const s of ['seo-autopilot', 'search-console-fix']) assert.ok(fs.existsSync(path.join(dir, '.claude', 'skills', s, 'SKILL.md')), s);
  fs.rmSync(dir, { recursive: true });
});
