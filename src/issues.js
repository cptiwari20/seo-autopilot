// Turn audit findings into GitHub issues through the gh CLI, one per finding, never twice.
import { execFileSync } from 'node:child_process';

const LABEL = 'seo-autopilot';
const marker = (id) => `<!-- seo-autopilot:${id} -->`;
const ghRun = (args, input) => execFileSync('gh', args, { encoding: 'utf8', input, stdio: ['pipe', 'pipe', 'pipe'] });

export function issueBody(f, host) {
  return `${f.detail ? f.detail + '\n\n' : ''}${f.fix ? `**Fix:** ${f.fix}\n\n` : ''}${f.urls.length ? `**Affected (${f.count}):**\n${f.urls.map((u) => `- ${u}`).join('\n')}\n\n` : ''}Severity: ${f.severity} · Area: ${f.category} · Site: ${host}\n\n${marker(f.id)}`;
}
/** Returns the repo, and which findings would be opened. Criticals and warnings only. */
export function planIssues(audit, gh = ghRun) {
  let repo;
  try {
    repo = JSON.parse(gh(['repo', 'view', '--json', 'nameWithOwner,visibility']));
  } catch (e) {
    throw new Error(`Could not read the GitHub repository. Install the gh CLI, run "gh auth login", and run this inside the repository. (${String(e.stderr || e.message).trim().split('\n')[0]})`);
  }
  const open = JSON.parse(gh(['issue', 'list', '--state', 'open', '--label', LABEL, '--limit', '500', '--json', 'body']));
  const findings = audit.findings.filter((f) => f.severity !== 'info');
  const create = findings.filter((f) => !open.some((i) => (i.body || '').includes(marker(f.id))));
  return { repo: repo.nameWithOwner, visibility: repo.visibility, create, existing: findings.length - create.length };
}
export function createIssues(plan, host, gh = ghRun) {
  gh(['label', 'create', LABEL, '--force', '--color', '1D76DB', '--description', 'Found by seo-autopilot']);
  return plan.create.map((f) => gh(['issue', 'create', '--title', `SEO: ${f.title}`.slice(0, 200), '--label', LABEL, '--body-file', '-'], issueBody(f, host)).trim());
}
