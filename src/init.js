// `seo init`: wire a repository up so the weekly run, the agent skill and the config are all in place.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export const PKG = process.env.SEO_AUTOPILOT_PKG || 'github:cptiwari20/seo-autopilot';

export function detect(cwd) {
  const has = (f) => fs.existsSync(path.join(cwd, f));
  let deps = {};
  if (has('package.json')) {
    try {
      const p = JSON.parse(fs.readFileSync(path.join(cwd, 'package.json'), 'utf8'));
      deps = { ...p.dependencies, ...p.devDependencies };
    } catch {}
  }
  let framework = 'unknown';
  let warning = '';
  if (deps.next) framework = 'next';
  else if (deps.astro) framework = 'astro';
  else if (deps.nuxt) framework = 'nuxt';
  else if (deps['@sveltejs/kit']) framework = 'sveltekit';
  else if (deps.gatsby) framework = 'gatsby';
  else if (deps['@remix-run/react'] || deps['react-router']) framework = 'remix';
  else if (deps['@11ty/eleventy']) framework = 'eleventy';
  else if (deps.vite && (deps.react || deps.vue)) {
    framework = 'vite-spa';
    warning = 'This looks like a client-rendered single-page app. AI crawlers do not run JavaScript, so pages need pre-rendering or SSR to be visible.';
  } else if (has('hugo.toml') || has('config.toml')) framework = 'hugo';
  else if (has('_config.yml')) framework = 'jekyll';
  else if (has('index.html')) framework = 'static';
  const dirs = ['content/blog', 'src/content/blog', 'content/posts', 'src/content/posts', '_posts', 'posts', 'blog', 'app/blog', 'src/pages/blog', 'content'];
  const contentDir = dirs.find((d) => has(d)) || 'content/blog';
  return { framework, contentDir, warning };
}

export function init(cwd, { site, force = false } = {}) {
  const wrote = [];
  const d = detect(cwd);
  const write = (rel, content, overwrite = force) => {
    const f = path.join(cwd, rel);
    if (fs.existsSync(f) && !overwrite) return wrote.push(`kept     ${rel}`);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, content);
    wrote.push(`created  ${rel}`);
  };
  write('seo.config.json', JSON.stringify({
    site: site || 'https://example.com',
    framework: d.framework,
    contentDir: d.contentDir,
    outDir: 'seo',
    maxPages: 100,
    keywords: [],
    competitors: [],
    prompts: [],
    maxPostsPerWeek: 2,
    postsPerRun: 1,
  }, null, 2) + '\n');
  write('.github/workflows/seo-autopilot.yml', fs.readFileSync(path.join(ROOT, 'templates', 'workflow.yml'), 'utf8').replaceAll('__PKG__', PKG));
  const skillSrc = path.join(ROOT, 'skills', 'seo-autopilot');
  const skillDst = path.join(cwd, '.claude', 'skills', 'seo-autopilot');
  if (!fs.existsSync(skillDst) || force) {
    fs.cpSync(skillSrc, skillDst, { recursive: true });
    wrote.push('created  .claude/skills/seo-autopilot/');
  } else wrote.push('kept     .claude/skills/seo-autopilot/');
  for (const a of ['listing-finder.md', 'listing-submitter.md']) write(`.claude/agents/${a}`, fs.readFileSync(path.join(ROOT, 'agents', a), 'utf8'));
  return { ...d, wrote };
}
