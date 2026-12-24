# seo-autopilot

Give it a website. It checks everything that decides whether the site can rank in Google and be cited by AI answer engines, fixes what can be fixed in code, drafts content that passes a quality gate, and leaves you a short list of the few things only you can do.

Open source, MIT. It runs inside Claude Code on your Claude sign-in; no Anthropic API key is needed. The audit itself needs no account at all.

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
| `LISTINGS.md` | Where your kind of business should be listed, ranked by fit and site reputation, with one consistent submission pack |
| `history.json` | Score and open issues per run, so each report says what changed |

Three more reports appear when you give it the data:

| Command | File | What it is |
|---|---|---|
| `seo visibility` | `VISIBILITY.md` | How often each AI engine names you for your buyers' questions, share of voice against rivals, and the sites behind answers that named a rival and not you |
| `seo gsc` | `SEARCH-CONSOLE.md` | Queries ranking 5–20 (fastest wins), pages that rank but do not get clicked, pages with no impressions |
| `seo logs` | `CRAWLERS.md` | Which crawlers visited, which were refused, and visits arriving from ChatGPT, Perplexity, Claude, Gemini and Copilot |

## Let Claude do the work (no API key)

The agent is a Claude Code skill, so the simplest way to use it is with your existing Claude sign-in. In the repository that holds your site:

```bash
npx github:cptiwari20/seo-autopilot init https://yoursite.com
```

This adds `seo.config.json`, the agent skill in `.claude/skills/`, and a weekly GitHub workflow. Then open the folder in Claude Code and say **"do SEO for this site"**.

Claude runs the audit, fixes the code for your framework (Next.js, Astro, Nuxt, SvelteKit, Remix, Hugo, Jekyll, Eleventy, static HTML), picks seed keywords and competitors, builds a topical map, writes posts that pass the quality gate, prepares listings, and ends with the short list of things only you can do. It all runs on your Claude plan.

To install the skill for every project instead:

```
/plugin marketplace add cptiwari20/seo-autopilot
/plugin install seo-autopilot@seo-autopilot
```

### Make it weekly

Pick one.

**A. Claude Code scheduled task.** In Claude Code, run `/schedule` and ask for: every Monday, run the seo-autopilot skill in weekly mode on this repository and open a pull request. It runs on your Claude plan. Scheduled tasks are a research preview and need a paid Claude plan.

**B. GitHub Actions on your Claude plan.** The workflow `init` added does the same thing on GitHub:

1. Commit and push the files `init` created.
2. Run `claude setup-token` on your machine and save the token it prints as the repository secret `CLAUDE_CODE_OAUTH_TOKEN` (Settings → Secrets and variables → Actions).
3. Allow the workflow to open pull requests (Settings → Actions → General → Workflow permissions → "Allow GitHub Actions to create and approve pull requests").

**C. GitHub Actions with an API key.** Same as B, with the secret `ANTHROPIC_API_KEY` instead. Use this if you have no Claude plan or prefer metered billing.

Whichever you pick, each Monday the live site is audited, the agent fixes what it can and drafts posts in Markdown, and **one pull request** arrives for you to review. Nothing reaches the live site until you merge it. With no Claude secret at all, the workflow still runs the audit and opens a pull request with the reports.

Optional free keys, as repository secrets or environment variables:

- `PSI_API_KEY`: makes the PageSpeed Insights check reliable ([get one](https://developers.google.com/speed/docs/insights/v5/get-started)).
- `OPR_API_KEY`: adds an Open PageRank link score ([get one](https://www.domcop.com/openpagerank/)).

## What it checks

- **Crawling and indexing:** HTTPS and redirects, www vs non-www, robots.txt, XML sitemap (missing, stale or incomplete), broken internal and outbound links, redirect chains, soft 404s, orphan pages, click depth, noindex, internal PageRank.
- **On-page:** titles, descriptions, H1, canonical, viewport, lang, Open Graph, image alt text, mixed content, favicon.
- **Content:** thin pages, missing about / contact / privacy / terms.
- **Structured data:** JSON-LD that does not parse, Organization and `sameAs`, Article author and dates.
- **AI search:** whether content exists without JavaScript (ChatGPT, Claude and Perplexity crawlers do not run it), whether robots.txt or the firewall blocks OAI-SearchBot, PerplexityBot, Claude-SearchBot and others, question-style headings, tables.
- **Performance:** PageSpeed Insights lab scores, real-user Core Web Vitals when available, accessibility, server response time.
- **Tracking and setup:** analytics tag, Search Console and Bing verification.
- **Meaning:** pages more than 40% identical, pages competing for one topic, pages far from the site's core subject, related pages that do not link to each other.
- **Passages:** question headings with no direct answer beneath them, figures with no source beside them, articles with no author, no date, no limitations section, or no update in 90 days.
- **Entity:** Organization `@id`, dead or wrong `sameAs` links, Person schema pointing at the company site.
- **Authority:** Tranco rank, Open PageRank, domain age, Wikidata entity.

## Commands

```
seo run [url]              Everything at once
seo audit [url]            Crawl and audit only
seo authority [domain]     Free authority signals
seo keywords <seed> ...    Keyword ideas from Google Autocomplete, by intent
seo compare <rival> ...    Competitor comparison and content gaps
seo lint <post.md> ...     Quality gate for Markdown posts (exit 1 on failure)
seo listings [url]         Where this business should be listed, ranked (--type, --industry, --region)
seo visibility             AI engines: mention rate, share of voice, citation gap (paid per call)
seo gsc [Queries.csv ...]  Search Console findings from CSV exports or a service account
seo logs <access.log ...>  Crawler activity and AI-assistant referrals from server logs
seo vet <domain> ...       Check a site before pitching or listing on it
seo init [url]             Wire up a repository
```

Options: `--max-pages N`, `--out DIR`, `--no-psi`, `--no-external`, `--json`, `--runs N`, `--engines claude,perplexity`, `--yes`.

## Where to get listed

```bash
npx github:cptiwari20/seo-autopilot listings https://yoursite.com
```

It reads the homepage, guesses the business type, industry and region, and picks from about 120 directories, review sites and marketplaces. A dentist in Texas and an AI tool get different lists. If the guess is wrong, correct it: `--type local --industry health --region us`.

`LISTINGS.md` puts five sites first. Order comes from fit with the business, then the site's reputation (its Tranco popularity rank), link type and cost. App marketplaces that need an integration you may not have are kept in their own section. Paste a profile URL into `seo/listings.json` once it is live, and the next run checks that it links to you and whether that link is followed or nofollow.

In Claude Code, the **`listing-finder`** agent does the whole job: ask "where should this business be listed?" It checks the guess against the real site, searches for niche directories and the ones your competitors use, vets each with `seo vet`, and adds them through `seo/listings-extra.json`. It never creates accounts, submits anything or buys links.

Maintainers refresh links and ranks with `node scripts/check-directories.mjs`.

## AI visibility

Add the questions your buyers ask to `seo.config.json` as `prompts`, then:

```bash
npx github:cptiwari20/seo-autopilot visibility
```

Each question is asked several times per engine (default 3), because the same question returns different brands on different runs. The report gives rates, keeps a history, and lists the citation gap per engine.

| Engine | Needs | Status |
|---|---|---|
| Claude | Nothing, where Claude Code is installed and signed in. Otherwise `ANTHROPIC_API_KEY` or `ant auth login` | Claude Code route tested with a stand-in CLI only; SDK route not yet run against a live key |
| Perplexity | `PERPLEXITY_API_KEY` | Written from the public API docs, not yet run against a live key |
| ChatGPT | `OPENAI_API_KEY` | Same |
| Gemini | `GEMINI_API_KEY` | Same |

Models are overridable with `SEO_CLAUDE_MODEL`, `SEO_PERPLEXITY_MODEL`, `SEO_OPENAI_MODEL`, `SEO_GEMINI_MODEL`. Through Claude Code the calls count against your plan's usage; through an API key they are billed per call. The command prints the call count first and asks for `--yes` above 60. Set `SEO_CLAUDE_VIA=api` to force the API route. API answers approximate, but do not exactly match, what the consumer apps show.

## Search Console and server logs

```bash
seo gsc Queries.csv Pages.csv      # exports from Search Console → Performance → Export
seo logs /var/log/nginx/access.log*
```

For automatic Search Console access, create a Google service account, add its email as a user on the property, and set `GOOGLE_APPLICATION_CREDENTIALS` to the key file. Logs can be Apache or Nginx combined format, or JSON lines from Cloudflare or Vercel.

## Positioning and conversion (software products)

Ranking is only worth something if visitors sign up. For software with a self-serve signup, the skill also applies the method in Wes Bush's [*The Product-Led Playbook*](https://productled.com/book/playbook/why-this-book-exists), summarised in [`references/product-led.md`](skills/seo-autopilot/references/product-led.md). The agent drafts an "obvious choice" statement and an ideal-user profile, audits the homepage offer (result, advantage, assurance, five sections, one clear call to action), the steps from signup to first value, and the pricing page. It keeps a six-step funnel scorecard in `seo/PRODUCT-LED.md`, and spends each weekly run on the steepest drop. If traffic is fine but signups are not, it fixes pages instead of writing more posts. The segment, ideal user, free plan and prices stay your decisions. It never invents results, proof or prices.

## The content quality gate

`seo lint` fails a post unless it has a named author, a stated original contribution, at least 700 words, question-style headings, a direct answer opening every section, three outside sources, two internal links, a risks-and-limitations section, no placeholder text, under 40% overlap with any other post, no self-ranking "best of" list, no padded FAQ, and no more posts in the same week than `maxPostsPerWeek`. These are the traits of pages that get cited, and the opposite of the scaled content Google's spam updates remove. Add it to CI to block low-quality drafts.

## What it does not do

- **It cannot guarantee a top ranking.** Nothing can. It removes what holds a site back and does the work that compounds; rankings follow over months.
- **It does not report Moz DA, Ahrefs DR or Semrush Authority Score.** Those are private scores that Google does not use. It reports the free signals that exist and does not invent a number.
- **It does not submit to directories or create accounts.** It prepares the submission pack and verifies the profiles afterwards. Each listing needs your login.
- **It does not publish.** Its work ends at a pull request.
- **Keyword ideas have no search volumes.** Those need a paid API or your own Search Console data.
- **It does not buy or exchange links.**
- **It does not render JavaScript.** It reads the raw HTML, which is exactly what non-Google AI crawlers see, but it cannot diff that against the rendered page.
- **Topical focus and duplicate detection use word statistics, not an embedding model.** Good for spotting problems and comparing runs; not a measure Google publishes.
- **No backlink index and no sentiment scoring.** The visibility report quotes how engines describe you instead of scoring it.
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
  "competitorNames": ["Rival One", "Rival Two"],
  "prompts": ["best invoicing tool for freelancers", "how do I chase late invoices automatically"],
  "maxPostsPerWeek": 2,
  "postsPerRun": 1
}
```

Leave `keywords`, `competitors` and `prompts` empty and the agent fills them in on its first run.

## Development

```bash
npm install
npm test
node bin/seo.js run https://example.com
```

Requires Node 20 or newer.
