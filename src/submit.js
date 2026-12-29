// `seo submit`: open a listing form in a visible browser, fill it, show the answers for review, and press the
// site's submit button only after the person presses "Confirm and submit". One confirmation sends one form.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { bareHost } from './util.js';
import { readForm, planForm, problems, PERSONAL } from './form.js';
import { reviewHtml } from './review.js';

export const home = () => process.env.SEO_AUTOPILOT_HOME || path.join(os.homedir(), '.seo-autopilot');
const json = (f, d) => (fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : d);
export const loadContact = () => json(path.join(home(), 'contact.json'), {});
export function saveContact(c) {
  fs.mkdirSync(home(), { recursive: true, mode: 0o700 });
  fs.writeFileSync(path.join(home(), 'contact.json'), JSON.stringify(c, null, 2), { mode: 0o600 });
}
export const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
export const answersFile = (outDir, name) => path.join(outDir, 'submissions', `${slug(name)}.json`);

/** A site given by name, by URL, or by nothing at all (then: the best ones not done yet). */
export function chooseSites(args, picked, { count = 5 } = {}) {
  const done = (d) => d.profileUrl || ['submitted', 'live'].includes(d.status);
  if (!args.length) return picked.filter((d) => !done(d) && !d.needs && d.site !== 'broken').slice(0, count).map((d) => ({ name: d.name, url: d.submitUrl || d.url }));
  return args.map((a) => {
    const byName = picked.find((d) => d.name.toLowerCase() === a.toLowerCase()) || picked.find((d) => slug(d.name).startsWith(slug(a)));
    if (byName && !/^https?:/.test(a)) return { name: byName.name, url: byName.submitUrl || byName.url, done: done(byName) };
    if (!URL.canParse(/^https?:/.test(a) ? a : `https://${a}`) || !/[.:]/.test(a)) throw new Error(`"${a}" is not in the listing plan. Give its name as shown in LISTINGS.md, or the address of its form.`);
    const url = new URL(/^https?:/.test(a) ? a : `https://${a}`).href;
    const host = bareHost(new URL(url).hostname);
    const byHost = picked.find((d) => bareHost(new URL(d.url).hostname) === host);
    return { name: byHost?.name || host, url, done: byHost ? done(byHost) : false, unknown: !byHost };
  });
}

export async function openBrowser({ headless = false, profile = path.join(home(), 'chrome') } = {}) {
  const { chromium } = await import('playwright-core');
  fs.mkdirSync(profile, { recursive: true, mode: 0o700 });
  try {
    // Its own profile: sign-ins made here are remembered, and your everyday Chrome is never touched.
    return await chromium.launchPersistentContext(profile, { channel: 'chrome', headless, viewport: null });
  } catch (e) {
    if (/ProcessSingleton|already in use|existing browser session/i.test(e.message)) throw new Error('Another "seo submit" window is still open. Close it and try again.');
    if (/not found|doesn't exist|install/i.test(e.message)) throw new Error('Google Chrome is needed for "seo submit" and was not found on this computer.');
    throw e;
  }
}

const at = (page, id) => page.locator(`[data-seo-id="${id}"]`);
/** Pages navigate and re-render while being read; try again rather than fail. */
export async function read(page) {
  for (let i = 0; ; i++) {
    try {
      return await page.evaluate(readForm);
    } catch (e) {
      if (i >= 3 || page.isClosed()) throw e;
      await page.waitForTimeout(800);
    }
  }
}

/** Put the planned answers in the page, then read them back. Returns the fields that did not take. */
export async function fill(page, plan) {
  const failed = [];
  for (const f of plan) {
    try {
      const el = at(page, f.id);
      if (f.type === 'choice') {
        for (const o of f.options) {
          const want = f.value.includes(o.label);
          const b = at(page, o.id);
          if (!f.chips) {
            if (want) await b.check({ timeout: 4000, force: true });
            continue;
          }
          const on = await b.evaluate((x) => x.getAttribute('aria-pressed') === 'true' || x.getAttribute('aria-checked') === 'true' || x.dataset.seoOn === '1');
          if (want === on) continue;
          await b.click({ timeout: 4000 });
          await b.evaluate((x, v) => (x.dataset.seoOn = v), want ? '1' : '0');
        }
      } else if (f.type === 'checkbox') await el.setChecked(!!f.value, { timeout: 4000, force: true });
      else if (f.type === 'select') {
        if (f.value) await el.selectOption({ label: f.value }, { timeout: 4000 });
      } else if (f.type === 'file') {
        if (f.value) {
          if (!fs.existsSync(f.value)) throw new Error('file not found');
          await el.setInputFiles(f.value, { timeout: 4000 });
        }
      } else {
        await el.fill(String(f.value ?? ''), { timeout: 4000 });
        const got = await el.inputValue();
        // Sites may tidy what was typed (a trailing slash, a phone format); an emptied or cut value is a failure.
        if (f.value && got.replace(/\W/g, '').length < String(f.value).replace(/\W/g, '').length * 0.8) throw new Error('the page changed the value');
      }
    } catch (e) {
      failed.push(`${f.label}: ${e.message.split('\n')[0].slice(0, 120)}`);
    }
  }
  return failed;
}

const THANKS = /thank you|thanks for (your )?(submi|list|sign)|successfully|has been (received|submitted)|submission received|is (now )?live|under review|we('ll| will) (review|be in touch)|check your (email|inbox)/i;
/** What happened after pressing the button. Anything short of clear evidence is "unsure". */
export function outcome(before, after) {
  const ids = (s) => s.fields.map((f) => f.label).join('|');
  const newThanks = THANKS.test(after.text) && !THANKS.test(before.text);
  if (newThanks && ids(after) !== ids(before)) return 'sent';
  if (after.errors.length && ids(after) === ids(before)) return 'errors';
  if (newThanks) return 'sent';
  if (after.fields.length && ids(after) !== ids(before) && (before.button?.next || after.button)) return 'next';
  return 'unsure';
}

/**
 * Take one site through fill, review and confirm. Resolves to 'submitted', 'skipped' or 'stopped'.
 * `log` prints progress; `remember(kind, value)` stores a fact the person typed.
 */
export async function runSite(ctx, site, { brand, contact, answers = {}, remember = () => {}, log = () => {}, settle = 2500 }) {
  const form = await ctx.newPage();
  const review = await ctx.newPage();
  let resolve;
  let next = new Promise((r) => (resolve = r));
  // Only the review tab gets this channel, so the directory's own page cannot confirm anything.
  await review.exposeBinding('seoAction', (_src, a) => resolve(a));
  const stop = () => resolve({ type: 'stop' });
  review.on('close', stop);
  form.on('close', stop);
  await review.setContent(reviewHtml);
  const wait = async () => {
    const a = await next;
    next = new Promise((r) => (resolve = r));
    return a;
  };
  const alive = () => !form.isClosed() && !review.isClosed();
  const show = async (view) => {
    await review.evaluate((v) => window.render(v), { site: site.name, ...view });
    await review.bringToFront();
  };
  const finish = async (r) => {
    review.off('close', stop);
    form.off('close', stop);
    await review.close().catch(() => {});
    await form.close().catch(() => {});
    return r;
  };

  let message = '';
  let state = null;
  let plan = [];
  let failed = [];
  const reread = async (keep = {}) => {
    state = await read(form);
    plan = planForm(state.fields, brand, { contact, answers: { ...answers, ...keep } });
    failed = state.fields.length ? await fill(form, plan) : [];
  };
  try {
    log(`Opening ${site.url}`);
    const res = await form.goto(site.url, { waitUntil: 'domcontentloaded', timeout: 45000 }).catch((e) => ({ error: e.message.split('\n')[0] }));
    if (res?.error) message = `The page did not open (${res.error}). Open the form in the other tab, then press "Read the form again".`;
    await form.waitForTimeout(settle);
    await reread();
    for (;;) {
      if (!alive()) return finish('stopped');
      await form.evaluate(() => scrollTo(0, 0)).catch(() => {}); // or a sticky header lands mid-picture
      const shot = state.fields.length ? `data:image/jpeg;base64,${(await form.screenshot({ type: 'jpeg', quality: 60, fullPage: true, timeout: 15000 }).catch(() => Buffer.alloc(0))).toString('base64')}` : '';
      await show({ url: state.url, title: state.title, fields: plan, button: state.button, captcha: state.captcha, login: state.login, blocked: state.blocked, failed, problems: problems(plan), shot, message, siteErrors: state.errors, mode: 'review' });
      message = '';
      const a = await wait();
      if (a.type === 'stop') return finish('stopped');
      if (a.type === 'skip') return finish('skipped');
      if (a.type === 'mine') return finish('submitted'); // the person sent it in the form tab
      if (a.type === 'show') {
        await form.bringToFront();
        continue;
      }
      if (a.type === 'read') {
        await reread();
        continue;
      }
      // Both "update" and "submit" carry the values exactly as shown on the review page.
      for (const f of plan) if (f.id in a.values) f.value = a.values[f.id];
      for (const f of plan) if (a.remember && f.kind && typeof f.value === 'string' && f.value && !f.source) remember(f.kind, f.value);
      failed = await fill(form, plan);
      if (a.type === 'update') continue;
      if (a.type !== 'submit') continue;
      const left = [...problems(plan), ...failed];
      if (!state.button) left.push('No submit button was found. Submit it in the form tab, then press "I submitted it myself"');
      if (left.length) {
        message = `Not sent: ${left.join('; ')}.`;
        continue;
      }
      const before = state;
      log(`Confirmed. Pressing "${state.button.label}" on ${site.name}`);
      await at(form, state.button.id).click({ timeout: 10000 });
      await form.waitForTimeout(settle);
      await form.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
      const after = await read(form);
      const how = outcome(before, after);
      if (how === 'next') {
        message = 'That step was accepted. This is the next step of the form.';
        await reread();
        continue;
      }
      if (how === 'errors') {
        // Same form again: keep what was typed and say what the site objected to.
        const keep = Object.fromEntries(plan.filter((f) => !f.promise).map((f) => [f.label, f.value]));
        state = after;
        plan = planForm(after.fields, brand, { contact, answers: { ...answers, ...keep } });
        failed = [];
        message = `${site.name} did not accept the form: ${after.errors.join('; ')}`;
        continue;
      }
      if (how === 'sent') {
        await show({ mode: 'done', url: after.url, text: after.text.slice(0, 400) });
        await Promise.race([wait(), review.waitForTimeout(20000).catch(() => {})]);
        return finish('submitted');
      }
      await show({ mode: 'ask', url: after.url });
      await form.bringToFront();
      const b = await wait();
      if (b.type === 'yes') return finish('submitted');
      if (b.type === 'stop') return finish('unsure');
      await reread();
    }
  } catch (e) {
    if (!alive()) return finish('stopped');
    await finish('stopped');
    throw e;
  }
}

/** Record a sent form so it is never sent twice by accident. */
export function recordSubmission(outDir, site, status) {
  const f = path.join(outDir, 'listings.json');
  const state = json(f, {});
  const today = new Date().toISOString().slice(0, 10);
  state[site.name] = { profileUrl: '', ...state[site.name], status, submittedAt: today, formUrl: site.url };
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(f, JSON.stringify(state, null, 2));
  if (site.unknown) {
    const x = path.join(outDir, 'listings-extra.json');
    const extra = json(x, []);
    if (!extra.some((d) => d.name === site.name)) fs.writeFileSync(x, JSON.stringify([...extra, { name: site.name, url: site.url, why: 'Added when its form was submitted.' }], null, 2));
  }
}
export { PERSONAL };
