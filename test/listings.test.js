import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parsePage } from '../src/page.js';
import { sellsLinksText } from '../src/research.js';
import { TYPES, INDUSTRIES, REGIONS, guessProfile, fits, scoreSite, readExtra, linkType, listings, listingsMarkdown, rankHost, applyProfile, reputation } from '../src/listings.js';

const all = JSON.parse(fs.readFileSync(new URL('../data/directories.json', import.meta.url), 'utf8'));
const names = (brand) => all.filter((d) => fits(d, brand)).map((d) => d.name);
const guess = (html, url) => guessProfile(parsePage(html, url), url);

test('catalogue: every entry is complete, unique and uses known tags', () => {
  assert.equal(new Set(all.map((d) => d.name)).size, all.length);
  for (const d of all) {
    for (const k of ['name', 'url', 'link', 'cost', 'gate', 'why']) assert.ok(d[k], `${d.name} has no ${k}`);
    assert.match(d.url, /^https:\/\//);
    assert.deepEqual(d.fit.filter((x) => ![...TYPES, 'any'].includes(x)), [], d.name);
    assert.deepEqual((d.industry || []).filter((x) => !INDUSTRIES.includes(x)), [], d.name);
    assert.deepEqual((d.region || []).filter((x) => !REGIONS.includes(x)), [], d.name);
  }
  for (const i of INDUSTRIES) assert.ok(all.some((d) => d.industry?.includes(i)), `nothing for ${i}`);
});

test('different businesses get different sites', () => {
  const dentist = names({ productType: ['local'], industry: ['health'], region: ['us'] });
  const saas = names({ productType: ['saas', 'ai'], industry: [], region: ['us'] });
  assert.ok(dentist.includes('Healthgrades') && dentist.includes('Google Business Profile'));
  assert.ok(!dentist.includes('G2') && !dentist.includes('Practo') && !dentist.includes('Avvo'));
  assert.ok(saas.includes('G2') && !saas.includes('Healthgrades') && !saas.includes('Google Business Profile'));
  assert.ok(names({ productType: ['local'], industry: ['health'], region: ['in'] }).includes('Practo'));
});

test('ranking prefers industry fit, then reputation', () => {
  const brand = { productType: ['local'], industry: ['legal'], region: ['us'] };
  const site = { fit: ['any'], link: 'unverified', cost: 'Free', rank: 5000 };
  assert.ok(scoreSite({ ...site, industry: ['legal'] }, brand) > scoreSite(site, brand));
  assert.ok(scoreSite(site, brand) > scoreSite({ ...site, rank: 900000 }, brand));
  assert.ok(scoreSite({ ...site, status: 'broken' }, brand) < scoreSite(site, brand));
});

test('the first five are the places buyers of that business look', () => {
  const top = (brand) => all.filter((d) => fits(d, brand) && !d.needs).sort((a, b) => scoreSite(b, brand) - scoreSite(a, brand)).slice(0, 5).map((d) => d.name);
  const has = (brand, ...want) => { const t = top({ industry: [], region: [], ...brand }); for (const w of want) assert.ok(t.includes(w), `${w} missing from ${t.join(', ')}`); };
  has({ productType: ['saas'] }, 'G2', 'Capterra (Gartner Digital Markets)');
  has({ productType: ['agency'] }, 'Clutch', 'GoodFirms');
  has({ productType: ['local'], industry: ['legal'], region: ['us'] }, 'Google Business Profile', 'Avvo');
  has({ productType: ['local'], region: ['in'] }, 'Google Business Profile', 'Justdial');
});

test('guesses the business from its homepage', () => {
  const clinic = guess('<title>Bright Smile Dental Clinic in Austin</title><h1>Family dentist</h1><p>Our clinic welcomes new patients. Book appointments or visit us. Opening hours 9-5. Patients love our dentists. Serving the United States and USA visitors.</p>', 'https://brightsmile.com');
  assert.deepEqual([clinic.productType[0], clinic.industry, clinic.region], ['local', ['health'], ['us']]);
  const app = guess('<title>Invoicing software platform</title><meta name="description" content="SaaS dashboard with a free trial"><h1>Software that chases invoices</h1>', 'https://invoicer.in');
  assert.deepEqual([app.productType, app.industry, app.region], [['saas'], [], ['in']]);
  assert.deepEqual(guess('<title>Hello</title>', 'https://x.com').productType, ['any']);
});

test('flags correct the guess and reject unknown values', () => {
  const b = applyProfile({ productType: ['saas'], industry: ['health'], region: [], profileGuessed: true }, { industry: 'none', region: 'us, in' });
  assert.deepEqual([b.productType, b.industry, b.region, b.profileGuessed], [['saas'], [], ['us', 'in'], false]);
  assert.throws(() => applyProfile({}, { type: 'spaceship' }), /spaceship/);
});

test('reads whether a live profile link is followed', () => {
  assert.equal(linkType('<a href="https://www.x.com/">x</a>', 'x.com'), 'followed');
  assert.equal(linkType('<a rel="nofollow ugc" href="https://x.com/">x</a>', 'x.com'), 'nofollow');
  assert.equal(linkType('<a href="https://notx.com/">x</a> x.com', 'x.com'), null);
  assert.equal(rankHost('https://business.yelp.com/a'), 'yelp.com');
  assert.equal(rankHost('https://www.rightmove.co.uk'), 'rightmove.co.uk');
});

test('agent finds are merged, checked and shown; gated sites stay apart', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seo-'));
  const f = path.join(dir, 'listings-extra.json');
  fs.writeFileSync(f, JSON.stringify([{ name: 'Niche | Guild', url: 'https://guild.example', why: 'Trade body' }, { name: 'No reason', url: 'https://a.example' }, { name: 'G2 again', url: 'https://www.g2.com/x', why: 'dupe' }]));
  assert.equal(readExtra(f, all).problems.length, 2);
  // A cached rank keeps this test off the network.
  fs.writeFileSync(path.join(dir, 'listings.json'), JSON.stringify({ 'Niche | Guild': { status: 'todo', profileUrl: '', rank: null }, Clutch: { status: 'todo', profileUrl: '' }, Behance: { status: 'submitted', profileUrl: '' } }));
  const md = listingsMarkdown(await listings(dir, { name: 'Acme', productType: ['saas'], industry: [], region: [] }, 'acme.com'));
  assert.match(md, /Niche \\\| Guild/);
  assert.match(md, /Niche sites found for this business/);
  const state = JSON.parse(fs.readFileSync(path.join(dir, 'listings.json'), 'utf8'));
  assert.ok(!state.Clutch && state.Behance, 'untouched rows are dropped, progress is kept');
  assert.equal(reputation(undefined), 'not checked');
  assert.match(reputation(null), /outside/);
  assert.match(reputation(3000000), /outside/);
  assert.match(md, /Skipped from seo\/listings-extra\.json/);
  assert.ok(md.indexOf('Slack Marketplace') > md.indexOf('Only once you have'));
});

test('vet spots link sales without flagging ordinary pricing', () => {
  assert.equal(sellsLinksText('<li>Do-follow <b>SEO</b> backlink</li><p>$49</p>', true), true);
  assert.equal(sellsLinksText('<h2>Buy backlinks today</h2>'), true);
  assert.equal(sellsLinksText('<p>Pro plan $49 per month, cancel any time</p>', true), false);
  assert.equal(sellsLinksText('<p>Our guide explains dofollow backlinks</p>', true), false);
});
