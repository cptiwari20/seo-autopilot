// AI visibility: ask each answer engine the buyer's questions several times and measure how often the brand is named.
// One answer proves nothing: the same question gets different brands on different runs, so everything here is a rate.
// Each engine is used only if its credentials are present. API calls are billed to your account;
// Claude through Claude Code counts against your plan's usage instead.
import fs from 'node:fs';
import path from 'node:path';
import { mapLimit, bareHost } from './util.js';
import os from 'node:os';
import { execFile, spawnSync } from 'node:child_process';

// Claude Code on this machine means Claude can be asked through the user's own sign-in (subscription), no API key.
let cli;
export const hasClaudeCli = () => (cli ??= process.env.SEO_CLAUDE_VIA === 'api' ? false : spawnSync('claude', ['--version'], { stdio: 'ignore' }).status === 0);
const urlsIn = (text) => [...new Set((text.match(/https?:\/\/[^\s)\]>"'`]+/g) || []).map((u) => u.replace(/[.,;:]+$/, '')))];

function askClaudeCode(q) {
  const prompt = `${WRAP(q)}\n\nEnd with a line "Sources:" followed by the full URL of every page you relied on, one per line.`;
  return new Promise((resolve, reject) => {
    // Run from a neutral folder so no project instructions or skills colour the answer.
    execFile('claude', ['-p', prompt, '--output-format', 'json', '--allowedTools', 'WebSearch', '--max-turns', '8'], { cwd: os.tmpdir(), timeout: 240000, maxBuffer: 8e6 }, (err, stdout) => {
      let d;
      try {
        d = JSON.parse(stdout);
      } catch {
        return reject(new Error(err ? `Claude Code: ${err.message.split('\n')[0]}` : 'Claude Code returned no JSON'));
      }
      if (d.is_error || typeof d.result !== 'string') return reject(new Error(`Claude Code: ${d.subtype || (d.errors || []).join('; ') || d.result || 'run failed'}`));
      resolve({ text: d.result, urls: urlsIn(d.result) });
    });
  });
}


const WRAP = (q) => `${q}\n\nSearch the web and answer the way you would for someone deciding what to buy. Name specific products or companies.`;
const post = async (url, headers, body) => {
  const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body), signal: AbortSignal.timeout(120000) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error?.message || `HTTP ${res.status}`);
  return data;
};

export const ENGINES = {
  claude: {
    label: 'Claude',
    // With Claude Code installed, questions go through its sign-in. Otherwise the Anthropic SDK resolves
    // credentials itself (API key, auth token, or an `ant auth login` profile).
    available: () => true,
    async ask(q) {
      if (hasClaudeCli()) return askClaudeCode(q);
      const { default: Anthropic } = await import('@anthropic-ai/sdk');
      const client = new Anthropic();
      const messages = [{ role: 'user', content: WRAP(q) }];
      let res;
      for (let i = 0; i < 4; i++) {
        res = await client.beta.messages.create({
          model: process.env.SEO_CLAUDE_MODEL || 'claude-opus-5-5',
          max_tokens: 4000,
          output_config: { effort: 'low' },
          betas: ['server-side-fallback-2026-07-01'],
          fallbacks: 'default',
          tools: [{ type: 'web_search_20260318', name: 'web_search', max_uses: 3 }],
          messages,
        });
        if (res.stop_reason !== 'pause_turn') break;
        messages.push({ role: 'assistant', content: res.content }); // server tool still running: hand the turn back
      }
      if (res.stop_reason === 'refusal') throw new Error('request declined');
      const text = res.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
      const cited = res.content.filter((b) => b.type === 'text').flatMap((b) => b.citations || []).map((c) => c.url).filter(Boolean);
      const retrieved = res.content.filter((b) => b.type === 'web_search_tool_result' && Array.isArray(b.content)).flatMap((b) => b.content.map((r) => r.url));
      return { text, urls: cited.length ? cited : retrieved };
    },
  },
  perplexity: {
    label: 'Perplexity',
    available: () => !!process.env.PERPLEXITY_API_KEY,
    async ask(q) {
      const d = await post('https://api.perplexity.ai/chat/completions', { authorization: `Bearer ${process.env.PERPLEXITY_API_KEY}` }, { model: process.env.SEO_PERPLEXITY_MODEL || 'sonar', messages: [{ role: 'user', content: WRAP(q) }] });
      return { text: d.choices?.[0]?.message?.content || '', urls: d.citations || (d.search_results || []).map((r) => r.url) };
    },
  },
  chatgpt: {
    label: 'ChatGPT',
    available: () => !!process.env.OPENAI_API_KEY,
    async ask(q) {
      const d = await post('https://api.openai.com/v1/responses', { authorization: `Bearer ${process.env.OPENAI_API_KEY}` }, { model: process.env.SEO_OPENAI_MODEL || 'gpt-5', tools: [{ type: 'web_search' }], input: WRAP(q) });
      const parts = (d.output || []).filter((o) => o.type === 'message').flatMap((o) => o.content || []).filter((c) => c.type === 'output_text');
      return { text: parts.map((p) => p.text).join(''), urls: parts.flatMap((p) => p.annotations || []).filter((a) => a.type === 'url_citation').map((a) => a.url) };
    },
  },
  gemini: {
    label: 'Gemini',
    available: () => !!(process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY),
    async ask(q) {
      const model = process.env.SEO_GEMINI_MODEL || 'gemini-2.5-flash';
      const d = await post(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, { 'x-goog-api-key': process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY }, { contents: [{ parts: [{ text: WRAP(q) }] }], tools: [{ google_search: {} }] });
      const c = d.candidates?.[0];
      // Gemini returns redirect links; the chunk title carries the real domain.
      return { text: (c?.content?.parts || []).map((p) => p.text || '').join(''), urls: (c?.groundingMetadata?.groundingChunks || []).map((g) => (g.web?.title && /\./.test(g.web.title) ? `https://${g.web.title}` : g.web?.uri)).filter(Boolean) };
    },
  },
};

const names = (re) => (s) => re.test(s);
const matcher = (aliases) => names(new RegExp(`(^|[^a-z0-9])(${aliases.filter(Boolean).map((a) => a.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})([^a-z0-9]|$)`, 'i'));
const domainOf = (u) => { try { return bareHost(new URL(u).hostname); } catch { return null; } };

export function plan({ prompts, runs, engines }) {
  const use = Object.keys(ENGINES).filter((e) => (!engines?.length || engines.includes(e)) && ENGINES[e].available());
  return { engines: use, calls: use.length * prompts.length * runs };
}

/**
 * brand: { name, host, aliases[] }   competitors: [{ name, host }]
 * Returns per-engine mention rates, share of voice, cited domains and the citation gap.
 */
export async function visibility({ prompts, brand, competitors = [], runs = 3, engines, log = () => {} }) {
  const { engines: use } = plan({ prompts, runs, engines });
  const isMe = matcher([brand.name, brand.host, ...(brand.aliases || [])]);
  const rivals = competitors.map((c) => ({ ...c, is: matcher([c.name, c.host]) }));
  const result = { generatedAt: new Date().toISOString(), runs, prompts: prompts.length, engines: [], errors: [] };

  for (const id of use) {
    const eng = ENGINES[id];
    log(`${eng.label}: ${prompts.length} prompts × ${runs} runs`);
    const jobs = prompts.flatMap((q) => Array.from({ length: runs }, () => q));
    let failed = null;
    const answers = await mapLimit(jobs, id === 'claude' && hasClaudeCli() ? 2 : 3, async (q) => {
      if (failed) return null;
      try {
        return { q, ...(await eng.ask(q)) };
      } catch (e) {
        failed = /authentication|api[_ ]?key|401/i.test(e.message) ? 'no working credentials (for Claude: install Claude Code and sign in, or run `ant auth login`, or set ANTHROPIC_API_KEY)' : e.message;
        return null;
      }
    });
    const ok = answers.filter(Boolean);
    if (!ok.length) {
      result.errors.push({ engine: eng.label, error: failed || 'no answers' });
      continue;
    }
    if (failed) result.errors.push({ engine: eng.label, error: `stopped early: ${failed}` });
    const byPrompt = prompts.map((q) => {
      const a = ok.filter((x) => x.q === q);
      return { prompt: q, answered: a.length, mentioned: a.filter((x) => isMe(x.text)).length, cited: a.filter((x) => x.urls.some((u) => domainOf(u) === brand.host)).length, rivals: rivals.filter((r) => a.some((x) => r.is(x.text))).map((r) => r.name) };
    });
    const voice = [{ name: brand.name, mentions: ok.filter((x) => isMe(x.text)).length }, ...rivals.map((r) => ({ name: r.name, mentions: ok.filter((x) => r.is(x.text)).length }))];
    const domains = new Map();
    const gap = new Map();
    for (const x of ok) {
      const ds = new Set(x.urls.map(domainOf).filter(Boolean));
      const rivalNamed = rivals.some((r) => r.is(x.text));
      for (const d of ds) {
        domains.set(d, (domains.get(d) || 0) + 1);
        // A page that informs answers naming rivals but not us is where a mention is missing.
        if (rivalNamed && !isMe(x.text) && d !== brand.host && !rivals.some((r) => r.host === d)) gap.set(d, (gap.get(d) || 0) + 1);
      }
    }
    const sorted = (m, n) => [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([domain, answers]) => ({ domain, answers }));
    const quote = ok.map((x) => x.text.split(/(?<=[.!?])\s+/).find((s) => isMe(s))).filter(Boolean).slice(0, 3).map((s) => s.slice(0, 240));
    result.engines.push({
      engine: eng.label, answers: ok.length,
      mentionRate: +(ok.filter((x) => isMe(x.text)).length / ok.length).toFixed(2),
      citationRate: +(ok.filter((x) => x.urls.some((u) => domainOf(u) === brand.host)).length / ok.length).toFixed(2),
      shareOfVoice: voice.map((v) => ({ ...v, share: +(v.mentions / (voice.reduce((n, y) => n + y.mentions, 0) || 1)).toFixed(2) })),
      byPrompt, citedDomains: sorted(domains, 20), citationGap: sorted(gap, 20), howDescribed: quote,
    });
  }
  return result;
}

/** Keep one line per run so the trend is visible; a single run is noise. */
export function recordVisibility(outDir, r) {
  const f = path.join(outDir, 'visibility-history.json');
  const hist = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : [];
  hist.push({ date: r.generatedAt.slice(0, 10), runs: r.runs, prompts: r.prompts, engines: r.engines.map((e) => ({ engine: e.engine, mentionRate: e.mentionRate, citationRate: e.citationRate })) });
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(f, JSON.stringify(hist.slice(-104), null, 2));
  return hist;
}

export function visibilityMarkdown(r, hist = []) {
  const pct = (x) => `${Math.round(x * 100)}%`;
  let md = `# AI visibility\n\n${r.prompts} buyer questions × ${r.runs} runs per engine, ${r.generatedAt.slice(0, 10)}. Rates, not rankings: an engine that names you in 1 run of 3 names you about a third of the time.\n\n`;
  if (!r.engines.length) return md + `No engine answered.\n\n${r.errors.map((e) => `- ${e.engine}: ${e.error}`).join('\n')}\n`;
  md += `| Engine | Answers | Names you | Cites your site |\n|---|---|---|---|\n${r.engines.map((e) => `| ${e.engine} | ${e.answers} | ${pct(e.mentionRate)} | ${pct(e.citationRate)} |`).join('\n')}\n`;
  if (r.errors.length) md += `\n${r.errors.map((e) => `> ${e.engine}: ${e.error}`).join('\n')}\n`;
  const prev = hist.at(-2);
  if (prev) md += `\nPrevious run (${prev.date}): ${prev.engines.map((e) => `${e.engine} ${pct(e.mentionRate)}`).join(', ')}.\n`;
  for (const e of r.engines) {
    md += `\n## ${e.engine}\n\n**Share of voice:** ${e.shareOfVoice.map((v) => `${v.name} ${pct(v.share)} (${v.mentions})`).join(' · ')}\n`;
    md += `\n| Question | Named you | Cited you | Rivals named |\n|---|---|---|---|\n${e.byPrompt.map((p) => `| ${p.prompt.replace(/\|/g, '/')} | ${p.mentioned}/${p.answered} | ${p.cited}/${p.answered} | ${p.rivals.join(', ') || '–'} |`).join('\n')}\n`;
    if (e.howDescribed.length) md += `\n**How it describes you:**\n\n${e.howDescribed.map((q) => `- ${q}`).join('\n')}\n`;
    md += `\n**Citation gap** — sites behind answers that named a rival and not you. Getting mentioned on these is the most direct route into this engine's answers:\n\n${e.citationGap.map((d) => `- ${d.domain} (${d.answers} answers)`).join('\n') || '_none found_'}\n`;
    md += `\n**Most-cited sites overall:** ${e.citedDomains.slice(0, 12).map((d) => `${d.domain} (${d.answers})`).join(', ') || 'none returned'}\n`;
  }
  md += `\nEach engine draws on different sources, and those change without notice. Build mentions across several kinds of site rather than relying on one.\n`;
  return md;
}
