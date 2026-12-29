// MCP server over stdio, so Claude Desktop, ChatGPT, Cursor and other clients can read the reports and run checks.
// Speaks both the current protocol (2026-07-28, no handshake) and the older ones that start with "initialize".
// Every tool is read-only: nothing here writes files, submits anything or spends credits.
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';

const MODERN = '2026-07-28';
const LEGACY = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const SERVER = { name: 'seo-autopilot', version: JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version };
const obj = (properties = {}, required = []) => ({ type: 'object', properties, required, additionalProperties: false });
const str = (description, extra = {}) => ({ type: 'string', description, ...extra });

export function createServer({ out, run }) {
  const reports = () => (fs.existsSync(out) ? fs.readdirSync(out).filter((f) => f.endsWith('.md')).sort() : []);
  const latest = () => {
    const f = path.join(out, 'report.json');
    if (!fs.existsSync(f)) throw new Error('No audit yet. Run "seo run <url>" in this folder, or use the audit_site tool.');
    return JSON.parse(fs.readFileSync(f, 'utf8')).audit;
  };
  const brief = (a) => ({ site: a.site, date: a.generatedAt, score: a.overall, scores: a.scores, crawled: a.stats.crawled, findings: a.findings.map((f) => ({ id: f.id, severity: f.severity, area: f.category, title: f.title, pages: f.count, fix: f.fix, who: f.owner === 'agent' ? 'code change' : 'site owner' })) });
  const tools = {
    list_reports: { description: 'List the SEO reports saved for this project.', inputSchema: obj(), call: () => ({ reports: reports() }) },
    read_report: { description: 'Read one saved report, for example TODO.md or SEARCH-CONSOLE.md.', inputSchema: obj({ name: str('File name from list_reports') }, ['name']), call: ({ name }) => { if (!reports().includes(name)) throw new Error(`No report called ${name}. Available: ${reports().join(', ') || 'none'}`); return fs.readFileSync(path.join(out, name), 'utf8'); } },
    latest_audit: { description: 'Score and open findings from the last saved audit.', inputSchema: obj({ severity: str('Only this severity', { enum: ['critical', 'warning', 'info'] }) }), call: ({ severity }) => { const b = brief(latest()); if (severity) b.findings = b.findings.filter((f) => f.severity === severity); return b; } },
    finding_details: { description: 'Full detail and affected URLs for one finding from the last audit.', inputSchema: obj({ id: str('Finding id from latest_audit') }, ['id']), call: ({ id }) => { const f = latest().findings.find((x) => x.id === id); if (!f) throw new Error(`No open finding "${id}".`); return f; } },
    audit_site: { description: 'Crawl a live public website and return its SEO and AI-search findings. Takes up to a minute.', inputSchema: obj({ url: str('Website address'), max_pages: { type: 'integer', minimum: 1, maximum: 50, description: 'Pages to crawl (default 15)' } }, ['url']), call: async ({ url, max_pages }) => brief(await run.audit(url, { maxPages: Math.min(50, max_pages || 15), psi: false, external: false })) },
    keyword_ideas: { description: 'Real Google Autocomplete phrases for a seed keyword, grouped by buyer intent. No search volumes.', inputSchema: obj({ seed: str('Seed phrase') }, ['seed']), call: ({ seed }) => run.keywords([seed.toLowerCase()]) },
    authority: { description: 'Free authority signals for a domain: popularity rank, age, link score, Wikidata.', inputSchema: obj({ domain: str('Domain name') }, ['domain']), call: ({ domain }) => run.authority(domain) },
    compare_content: { description: 'Compare a page with pages that rank for the same search: missing subjects, questions and formats.', inputSchema: obj({ url: str('Your page'), rivals: { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: 8, description: 'Pages ranking for the target search' } }, ['url', 'rivals']), call: ({ url, rivals }) => { if ([url, ...rivals].some((u) => !/^https?:\/\//i.test(u))) throw new Error('Give full http(s) addresses.'); return run.optimize(url, rivals); } },
  };
  const list = Object.entries(tools).map(([name, t]) => ({ name, description: t.description, inputSchema: t.inputSchema, annotations: { readOnlyHint: true } }));
  const cache = { ttlMs: 3600000, cacheScope: 'public' };
  const instructions = 'SEO and AI-search audits. Start with latest_audit; if there is none, use audit_site.';

  return async function handle(msg) {
    if (!msg || typeof msg !== 'object' || msg.id === undefined || !msg.method) return null; // notifications need no answer
    const reply = (result) => ({ jsonrpc: '2.0', id: msg.id, result: { resultType: 'complete', _meta: { 'io.modelcontextprotocol/serverInfo': SERVER }, ...result } });
    const error = (code, message, data) => ({ jsonrpc: '2.0', id: msg.id, error: { code, message, ...(data && { data }) } });
    const p = msg.params || {};
    const wanted = p._meta?.['io.modelcontextprotocol/protocolVersion'];
    if (wanted && wanted !== MODERN) return error(-32022, 'Unsupported protocol version', { supported: [MODERN], requested: wanted });
    switch (msg.method) {
      case 'server/discover': return reply({ supportedVersions: [MODERN], capabilities: { tools: {} }, instructions, ...cache });
      case 'initialize': return { jsonrpc: '2.0', id: msg.id, result: { protocolVersion: LEGACY.includes(p.protocolVersion) ? p.protocolVersion : LEGACY[0], capabilities: { tools: {} }, serverInfo: SERVER, instructions } };
      case 'ping': return reply({});
      case 'tools/list': return reply({ tools: list, ...cache });
      case 'tools/call': {
        if (!Object.hasOwn(tools, p.name)) return error(-32602, `Unknown tool: ${p.name}`);
        const t = tools[p.name];
        const missing = t.inputSchema.required.filter((k) => p.arguments?.[k] === undefined);
        if (missing.length) return reply({ content: [{ type: 'text', text: `Missing: ${missing.join(', ')}` }], isError: true });
        try {
          const r = await t.call(p.arguments || {});
          return reply({ content: [{ type: 'text', text: typeof r === 'string' ? r : JSON.stringify(r, null, 2) }], isError: false });
        } catch (e) {
          return reply({ content: [{ type: 'text', text: e.message }], isError: true });
        }
      }
      default: return error(-32601, `Method not found: ${msg.method}`);
    }
  };
}

export async function serve(opts, input = process.stdin, output = process.stdout) {
  const handle = createServer(opts);
  const pending = new Set();
  for await (const line of readline.createInterface({ input, crlfDelay: Infinity })) {
    if (!line.trim()) continue;
    let msg;
    try {
      msg = JSON.parse(line);
    } catch {
      output.write('{"jsonrpc":"2.0","id":null,"error":{"code":-32700,"message":"Parse error"}}\n');
      continue;
    }
    const job = handle(msg).then((r) => r && output.write(JSON.stringify(r) + '\n')).finally(() => pending.delete(job));
    pending.add(job);
  }
  await Promise.all(pending);
}
