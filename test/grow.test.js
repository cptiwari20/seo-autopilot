import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as grow from '../src/grow.js';

const fill = (from, n, v) => Object.fromEntries(Array.from({ length: n }, (_, i) => [grow.addDays(from, i), v]));

test('days: newest first, and a capture from another site is refused', () => {
  const d = grow.parseDays(['#for sc-domain:a.com date\n#end 2026-12-03\n1/10/5.5', '0/0/—\n2/20/4'], 'a.com');
  assert.deepEqual(d, { '2026-12-03': [1, 10, 5.5], '2026-12-02': [0, 0, 0], '2026-12-01': [2, 20, 4] });
  assert.throws(() => grow.parseDays(['#for sc-domain:b.com date'], 'a.com'), /Expected sc-domain:a.com/);
});

test('table: names keep pipes and query strings', () => {
  const t = grow.parseTable(['#for sc-domain:a.com page\nhttps://a.com/‽x≡1|y|1/1200/4.7'], 'a.com', 'page');
  assert.deepEqual(t, [{ name: 'https://a.com/?x=1|y', clicks: 1, impressions: 1200, position: 4.7 }]);
});

test('judge: chance, a real win, and a win the whole site shared', () => {
  const m = (clicks, impressions = 1000, position = 5) => ({ clicks, impressions, position });
  const flat = [{ clicks: 100 }, { clicks: 100 }];
  assert.equal(grow.judge(m(3), m(6), ...flat).verdict, 'no clear change');
  assert.equal(grow.judge(m(5), m(20), ...flat).verdict, 'better');
  assert.equal(grow.judge(m(30), m(10), ...flat).verdict, 'worse');
  assert.equal(grow.judge(m(20), m(40), { clicks: 100 }, { clicks: 200 }).verdict, 'no clear change');
  assert.equal(grow.judge(m(0, 10), m(1, 20), ...flat).verdict, 'too little data');
  assert.equal(grow.judge(m(2, 500, 9), m(3, 500, 6), ...flat).verdict, 'ranks higher, clicks unproven');
});

test('a test waits for its window and is not judged on missing days', () => {
  const t = { id: 't1', site: 'a.com', url: 'https://a.com/x', type: 'title', date: '2026-11-01' };
  assert.equal(grow.due(t, '2026-11-17'), false);
  assert.equal(grow.due(t, '2026-11-18'), true);
  const page = { ...fill('2026-10-04', 28, [1, 50, 5]), ...fill('2026-11-01', 29, [4, 50, 5]) };
  const site = fill('2026-10-04', 57, [10, 500, 5]);
  grow.readTest(t, page, fill('2026-10-04', 35, [10, 500, 5]), '2026-12-05');
  assert.deepEqual(t.results, {});
  grow.readTest(t, page, site, '2026-12-05');
  assert.equal(t.results[28].verdict, 'better');
  assert.equal(grow.lessons([t]).find((l) => l.type === 'title').reading, 'too early to say');
  assert.ok(grow.lessons([t]).find((l) => l.type === 'title').weight > 1);
});

test('pace: no forecast from a handful of clicks', () => {
  const goal = { clicksPerDay: 1000, by: '2027-02-28' };
  const few = grow.pace(fill('2026-11-01', 56, [0.5, 100, 5]), goal, '2026-12-29');
  assert.equal(few.forecast, null);
  assert.equal(few.onPace, false);
  const many = grow.pace({ ...fill('2026-11-01', 28, [10, 100, 5]), ...fill('2026-11-29', 28, [20, 100, 5]) }, goal, '2026-12-29');
  assert.equal(many.weekly, 19);
  assert.equal(many.onPace, false);
});

test('opportunities: a page under test waits, paused sites and ignored names are left out', () => {
  const sites = [{ domain: 'a.com', ignore: ['wrongname', 'a.com'] }, { domain: 'b.com', paused: 'watch only' }];
  const page = { name: 'https://a.com/x', clicks: 3, impressions: 1700, position: 4.7 };
  const data = { 'a.com': { pages: [page], queries: [{ name: 'wrongname shop', clicks: 0, impressions: 400, position: 5 }, { name: 'due date', clicks: 0, impressions: 47, position: 1.4 }] }, 'b.com': { pages: [{ ...page, name: 'https://b.com/' }] } };
  const tests = [{ url: 'https://a.com/x', type: 'content', date: '2026-12-29' }];
  const o = grow.opportunities({ sites, data, tests, today: '2026-12-31' });
  assert.equal(o.next.length, 1);
  assert.equal(o.next[0].waitUntil, '2027-01-29');
  data['a.com'].ai = [{ name: 'https://a.com/x', clicks: 1, impressions: 1650 }];
  const withAi = grow.opportunities({ sites, data, tests, today: '2026-12-31' });
  assert.equal(withAi.next.length, 0);
  assert.equal(withAi.inAnswers[0].ai, 1650);
  assert.deepEqual(o.answered.map((a) => a.query), ['due date']);
});

test('ingest stores a capture once; a second change to a page under test is refused', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'grow-'));
  fs.writeFileSync(path.join(dir, 'portfolio.json'), JSON.stringify({ goal: { clicksPerDay: 1000, by: '2027-02-28', site: 'a.com' }, sites: [{ domain: 'a.com' }] }));
  fs.mkdirSync(path.join(dir, 'capture'));
  fs.writeFileSync(path.join(dir, 'capture', 'a.com.json'), JSON.stringify({ days: ['#for sc-domain:a.com date\n#end 2026-12-29\n1/10/5'] }));
  const p = grow.open(dir);
  assert.deepEqual(grow.ingest(p), { read: ['a.com'], problems: [] });
  grow.addTest(p, { url: 'https://www.a.com/x', what: 'New title', type: 'title', date: '2026-12-29' });
  assert.throws(() => grow.addTest(p, { url: 'https://www.a.com/x', what: 'Again', type: 'content', date: '2027-01-05' }), /under test until 2027-01-29/);
  grow.save(p);
  assert.match(grow.growthMarkdown(grow.open(dir)), /Not on pace/);
  assert.deepEqual(grow.ingest(p).problems, ['a.com: not captured']);
});
