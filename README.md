# seo-autopilot

Give it a website. It checks everything that decides whether the site can rank in Google and be cited by AI answer engines, fixes what can be fixed in code, drafts content that passes a quality gate, and leaves you a short list of the few things only you can do.

Open source, MIT. One dependency. No paid API required.

```bash
npx github:cptiwari20/seo-autopilot run https://yoursite.com
```

That writes a `seo/` folder:

| File | What it is |
|---|---|
| `report.html` | Dashboard: score, issues, checklist, speed, crawler access, authority, competitor charts, keywords |
| `TODO.md` | Every issue, split into **the agent can fix** and **needs you** |
| `CHECKLIST.md` | The launch checklist: HTTPS, sitemap, Search Console, GA4, Core Web Vitals, and so on |
| `REPORT.md` | The full audit in Markdown |
| `KEYWORDS.md` | Keyword ideas grouped by buyer intent |
| `COMPETITORS.md` | Side-by-side with competitors, and the topics they cover that you do not |
| `LISTINGS.md` | The directories and review sites that fit your product, with one consistent submission pack |

## Hands-off mode: connect a repository

In the repository that holds your site:

```bash
npx github:cptiwari20/seo-autopilot init https://yoursite.com
```

This adds three things: `seo.config.json`, a weekly GitHub workflow, and the agent skill in `.claude/skills/`. Then:

1. Commit and push those files.
2. Add the repository secret `ANTHROPIC_API_KEY` (Settings → Secrets and variables → Actions).
3. Allow the workflow to open pull requests (Settings → Actions → General → Workflow permissions → "Allow GitHub Actions to create and approve pull requests").

Every Monday the workflow audits the live site, the agent fixes what it can in the code and drafts posts in Markdown, and **one pull request** arrives for you to review. Nothing reaches the live site until you merge it. Without the API key the workflow still runs the audit and opens a pull request with the reports.

Optional free keys, as repository secrets or environment variables:

- `PSI_API_KEY`: makes the PageSpeed Insights check reliable ([get one](https://developers.google.com/speed/docs/insights/v5/get-started)).
- `OPR_API_KEY`: adds an Open PageRank link score ([get one](https://www.domcop.com/openpagerank/)).

## Use it as a Claude Code skill

After `init`, open the repository in Claude Code and say "do SEO for this site". Or install it everywhere:

```
/plugin marketplace add cptiwari20/seo-autopilot
/plugin install seo-autopilot@seo-autopilot
```

The skill runs the audit, fixes the code for your framework (Next.js, Astro, Nuxt, SvelteKit, Remix, Hugo, Jekyll, Eleventy, static HTML), picks seed keywords and competitors, builds a topical map, writes posts, prepares listings, and ends with a hand-off list.

## What it checks

- **Crawling and indexing:** HTTPS and redirects, www vs non-www, robots.txt, XML sitemap (missing, stale or incomplete), broken internal and outbound links, redirect chains, soft 404s, orphan pages, click depth, noindex, internal PageRank.
- **On-page:** titles, descriptions, H1, canonical, viewport, lang, Open Graph, image alt text, mixed content, favicon.
- **Content:** thin pages, missing about / contact / privacy / terms.
- **Structured data:** JSON-LD that does not parse, Organization and `sameAs`, Article author and dates.
- **AI search:** whether content exists without JavaScript (ChatGPT, Claude and Perplexity crawlers do not run it), whether robots.txt or the firewall blocks OAI-SearchBot, PerplexityBot, Claude-SearchBot and others, question-style headings, tables.
- **Performance:** PageSpeed Insights lab scores, real-user Core Web Vitals when available, accessibility, server response time.
- **Tracking and setup:** analytics tag, Search Console and Bing verification.
- **Authority:** Tranco rank, Open PageRank, domain age, Wikidata entity.

## Commands

```
seo run [url]              Everything at once
seo audit [url]            Crawl and audit only
seo authority [domain]     Free authority signals
seo keywords <seed> ...    Keyword ideas from Google Autocomplete, by intent
seo compare <rival> ...    Competitor comparison and content gaps
seo lint <post.md> ...     Quality gate for Markdown posts (exit 1 on failure)
seo listings               Directory tracker from seo/brand.json
seo init [url]             Wire up a repository
```

Options: `--max-pages N`, `--out DIR`, `--no-psi`, `--no-external`, `--json`.

## The content quality gate

`seo lint` fails a post unless it has a named author, at least 700 words, question-style headings, a direct answer opening every section, three outside sources, two internal links, a risks-and-limitations section, no placeholder text, under 40% overlap with any other post, and no more posts in the same week than `maxPostsPerWeek`. These are the traits of pages that get cited, and the opposite of the scaled content Google's spam updates remove. Add it to CI to block low-quality drafts.

## What it does not do

- **It cannot guarantee a top ranking.** Nothing can. It removes what holds a site back and does the work that compounds; rankings follow over months.
- **It does not report Moz DA, Ahrefs DR or Semrush Authority Score.** Those are private scores that Google does not use. It reports the free signals that exist and does not invent a number.
- **It does not submit to directories or create accounts.** It prepares the submission pack and verifies the profiles afterwards. Each listing needs your login.
- **It does not publish.** Its work ends at a pull request.
- **Keyword ideas have no search volumes.** Those need a paid API or your own Search Console data.
- **It does not buy or exchange links.**
- **The crawler-access test sends each bot's user-agent from your machine.** A firewall that checks crawler IP addresses can still behave differently for the real bot.

## Configuration

`seo.config.json`:

```json
{
  "site": "https://yoursite.com",
  "contentDir": "content/blog",
  "maxPages": 100,
  "keywords": ["invoice software for freelancers"],
  "competitors": ["https://rival-one.com", "https://rival-two.com"],
  "maxPostsPerWeek": 2,
  "postsPerRun": 1
}
```

Leave `keywords` and `competitors` empty and the agent fills them in on its first run.

## Development

```bash
npm install
npm test
node bin/seo.js run https://example.com
```

Requires Node 20 or newer.
