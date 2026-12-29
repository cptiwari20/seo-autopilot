import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { kindOf, planForm, problems } from '../src/form.js';
import { chooseSites, openBrowser, outcome, read, recordSubmission, runSite } from '../src/submit.js';

const brand = { name: 'Acme', url: 'https://acme.com', tagline: 'We fix invoices.', shortDescription: 'Acme chases late invoices for small firms.', longDescription: 'x'.repeat(300), services: ['Custom apps'], country: 'India', profiles: ['https://www.linkedin.com/company/acme'] };
const field = (label, o = {}) => ({ id: label, type: 'text', label, value: '', required: false, maxLength: null, ...o });

test('recognises what a field asks for', () => {
  const want = { 'Agency name': 'name', Website: 'url', 'Your name': 'contactName', 'Direct work email': 'workEmail', 'LinkedIn URL': 'linkedin', 'Logo URL': 'logo', 'One-liner a business owner understands': 'tagline', 'Short description': 'shortDescription', 'Tell us about your company': 'longDescription', 'State / region': 'state', 'What is your favourite colour?': null };
  for (const [label, kind] of Object.entries(want)) assert.equal(kindOf(field(label)), kind, label);
});

test('fills facts only, and never ticks a promise', () => {
  const plan = planForm([
    field('Company name'), field('Annual revenue', { required: true }), field('Description', { maxLength: 60 }), field('Description of clients', { maxLength: 5 }),
    { ...field('Services'), type: 'choice', multiple: true, value: [], options: [{ label: 'Custom apps' }, { label: 'Voice agents' }] },
    { ...field('I agree to the terms', { required: true }), type: 'checkbox', value: true },
    { ...field('Send me the newsletter'), type: 'checkbox', value: true },
    field('Country', { value: 'United States' }), field('City', { value: 'Austin' }),
  ], brand, { answers: { 'I agree to the terms': true } });
  const v = Object.fromEntries(plan.map((f) => [f.label, f.value]));
  assert.equal(v['Company name'], 'Acme');
  assert.equal(v['Annual revenue'], '');
  assert.equal(v.Description, brand.shortDescription, 'uses the longest text that fits, never a cut one');
  assert.equal(v['Description of clients'], '');
  assert.deepEqual(v.Services, ['Custom apps']);
  assert.equal(v['I agree to the terms'], false);
  assert.equal(v['Send me the newsletter'], false);
  assert.equal(v.Country, 'India');
  assert.equal(plan.at(-1).source, 'already in the form');
  assert.deepEqual(problems(plan), ['Annual revenue is empty', 'I agree to the terms is not ticked']);
});

test('chooses sites and refuses unknown names', () => {
  const picked = [{ name: 'Clutch', url: 'https://clutch.co/a', status: 'todo' }, { name: 'G2', url: 'https://g2.com', status: 'submitted' }, { name: 'Slack', url: 'https://slack.com', status: 'todo', needs: 'an app' }];
  assert.deepEqual(chooseSites([], picked).map((s) => s.name), ['Clutch']);
  assert.equal(chooseSites(['g2'], picked)[0].done, true);
  assert.equal(chooseSites(['https://www.clutch.co/join'], picked)[0].name, 'Clutch');
  assert.throws(() => chooseSites(['nonsense'], picked), /not in the listing plan/);
});

test('claims success only on clear evidence', () => {
  const s = (o) => ({ fields: [field('Name')], errors: [], text: '', button: null, ...o });
  assert.equal(outcome(s(), s({ fields: [], text: 'Thank you for submitting' })), 'sent');
  assert.equal(outcome(s(), s({ errors: ['Email is taken'] })), 'errors');
  assert.equal(outcome(s(), s({ fields: [], text: 'Home' })), 'unsure');
  assert.equal(outcome(s({ button: { next: true } }), s({ fields: [field('City')] })), 'next');
});

test('a newsletter box or sign-in page is not a listing form', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seo-read-'));
  let ctx;
  try {
    ctx = await openBrowser({ headless: true, profile: dir });
  } catch (e) {
    return t.skip(e.message);
  }
  try {
    const page = await ctx.newPage();
    for (const html of ['<main><form><input type="email" aria-label="Price tracker"><button>Subscribe</button></form></main>', '<main><form><input type="email"><input type="password"><button>Log in</button></form></main>']) {
      await page.setContent(html);
      const f = await read(page);
      assert.deepEqual([f.fields, f.button], [[], null]);
    }
    await page.setContent('<main><form><label>Company name <input></label><label>Website <input></label><a href="#">Next →</a><a href="#">Help</a></form></main>');
    assert.deepEqual((({ label, next }) => ({ label, next }))((await read(page)).button), { label: 'Next →', next: true });
  } finally {
    await ctx.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// ---------- the whole flow against a practice directory, in a real browser ----------
const FORM = `<header><input placeholder="Search"></header><main><h1>List your agency</h1>
<div><label>Agency name *</label><input id="n"></div><div><label>Direct work email *</label><input id="e" type="email"></div>
<label>Country <input id="c" value="United States"></label>
<section><label>Services *</label><div><button type="button" class="chip">Custom apps</button><button type="button" class="chip">Voice agents</button></div>
<div><label>One-liner * <span>(0/40)</span></label><input id="o"></div></section>
<label for="t" style="display:none">Company size</label><label for="t">Team page</label><input id="t">
<details><summary>Optional</summary><label>Budget</label><input id="b"></details>
<label><input type="checkbox" id="p"> I'll answer requests within a day</label>
<button id="go" type="button">List my agency free</button></main><footer><form><input type="email" placeholder="your@email.com"><button>Subscribe</button></form></footer>
<script>const on=new Set();for(const b of document.querySelectorAll('.chip'))b.onclick=()=>{on.has(b.textContent)?on.delete(b.textContent):on.add(b.textContent)};
document.getElementById('go').onclick=async()=>{const g=(i)=>document.getElementById(i);await fetch('/send',{method:'POST',body:JSON.stringify({n:g('n').value,e:g('e').value,c:g('c').value,o:g('o').value,p:g('p').checked,s:[...on]})});document.querySelector('main').innerHTML='<h1>Thank you for submitting your agency</h1>'}</script>`;

test('fills, waits for confirmation, then sends exactly once', async (t) => {
  const sent = [];
  const server = http.createServer(async (req, res) => {
    if (req.method === 'POST') {
      let b = '';
      for await (const c of req) b += c;
      sent.push(JSON.parse(b));
    }
    res.setHeader('content-type', 'text/html');
    res.end(FORM);
  }).listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seo-submit-'));
  let ctx;
  try {
    ctx = await openBrowser({ headless: true, profile: path.join(dir, 'chrome') });
  } catch (e) {
    server.close();
    return t.skip(e.message);
  }
  try {
    const known = {};
    const reviewTab = async () => {
      for (;;) {
        for (const p of ctx.pages()) if (await p.locator('#do-submit').count().catch(() => 0)) return p;
        await new Promise((r) => setTimeout(r, 50));
      }
    };
    const site = { name: 'Practice', url: `http://127.0.0.1:${server.address().port}/`, unknown: true };
    const run = runSite(ctx, site, { brand, contact: {}, remember: (k, v) => (known[k] = v), settle: 300 });
    const review = await reviewTab();
    const box = (label) => review.locator('.f', { hasText: label });
    assert.match(await review.locator('main').innerText(), /Direct work email is empty/);
    assert.equal(await box('Agency name').locator('input').inputValue(), 'Acme');
    assert.equal(await box('Country').locator('input').inputValue(), 'India');
    assert.equal(await review.locator('.f', { hasText: 'Subscribe' }).count(), 0);

    assert.equal(await box('One-liner').locator('input').inputValue(), 'We fix invoices.');
    assert.equal(await box('Team page').count(), 1);
    assert.equal(await box('Company size').count() + await box('Budget').count(), 0, 'hidden questions stay out');
    assert.equal(await review.getByText('These could not be filled in').count(), 0);

    // Confirming too early sends nothing.
    await review.click('#do-submit');
    await review.getByText('Not sent:').waitFor();
    assert.equal(sent.length, 0);

    await box('Direct work email').locator('input').fill('sam@acme.com');
    await box("I'll answer requests").locator('input').check();
    await review.click('#do-submit');
    await review.locator('#do-ok').waitFor();
    await review.click('#do-ok');
    assert.equal(await run, 'submitted');
    assert.deepEqual(sent, [{ n: 'Acme', e: 'sam@acme.com', c: 'India', o: 'We fix invoices.', p: true, s: ['Custom apps'] }]);
    assert.equal(known.workEmail, 'sam@acme.com');

    recordSubmission(dir, site, 'submitted');
    assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'listings.json'))).Practice.status, 'submitted');

    // Closing the window sends nothing.
    const second = runSite(ctx, site, { brand, contact: { workEmail: 'sam@acme.com' }, settle: 300 });
    await (await reviewTab()).close();
    assert.equal(await second, 'stopped');
    assert.equal(sent.length, 1);
  } finally {
    await ctx.close();
    server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
