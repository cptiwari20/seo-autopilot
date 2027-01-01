# SEO Autopilot: open-source SEO agent for Google and AI search

[![CI](https://github.com/cptiwari20/seo-autopilot/actions/workflows/ci.yml/badge.svg)](https://github.com/cptiwari20/seo-autopilot/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-green)](LICENSE)
[![Node 20+](https://img.shields.io/badge/node-20%2B-blue)](package.json)

Give it a website. SEO Autopilot checks what decides whether the site can rank in Google and be cited by AI answer engines (GEO and AEO), fixes what can be fixed in code, drafts content that passes a quality gate, measures whether each change worked, and leaves you a short list of the few things only you can do.

Use it as a **Claude Code skill**, a **command-line tool**, a **GitHub Action** or an **MCP server**. Open source, MIT. It runs on your Claude sign-in, so no Anthropic API key is needed, and the audit itself needs no account at all.

```bash
npx github:cptiwari20/seo-autopilot run https://yoursite.com
```

![Sample SEO Autopilot report: score, trend, issues and checklist](docs/report.png)

_Sample report with made-up data._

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

More reports appear when you give it the data:

| Command | File | What it is |
|---|---|---|
| `seo visibility` | `VISIBILITY.md` | How often each AI engine names you for your buyers' questions, share of voice against rivals, and the sites behind answers that named a rival and not you |
| `seo gsc` | `SEARCH-CONSOLE.md` | Queries ranking 5–20 (fastest wins), pages that rank but do not get clicked, pages with no impressions, what gained or lost clicks since the previous period, tracked keyword positions |
| `seo index` | `INDEXING.md` | Which pages Google has indexed, why the others are not, and the ten to request by hand |
| `seo impact` | `IMPACT.md` | Whether each change helped, 7, 14, 28 and 56 days later |
| `seo ga4` | `ANALYTICS.md` | Visits and key events by channel, search landing page and AI assistant |
| `seo teardown` | `TEARDOWN-<rival>.md` | The kinds of page a rival publishes, how they are built, and which of them you have no answer to |
| `seo optimize` | `OPTIMIZE.md` | What pages that already rank cover and yours does not |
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

Add the secret `GOOGLE_SERVICE_ACCOUNT_JSON` (the contents of a service account key file) and the weekly run also reads Search Console, index status, the effect of past changes and, with `ga4Property` set, Google Analytics.

Optional free keys, as repository secrets or environment variables:

- `PSI_API_KEY`: makes the PageSpeed Insights check reliable ([get one](https://developers.google.com/speed/docs/insights/v5/get-started)).
- `OPR_API_KEY`: adds an Open PageRank link score ([get one](https://www.domcop.com/openpagerank/)).

## Use it as a GitHub Action

One check in an existing pipeline. It writes the to-do list to the job summary and can block on a low score.

```yaml
- uses: cptiwari20/seo-autopilot@v0.2.0
  with:
    url: https://yoursite.com
    fail-under: 80
```

Inputs: `url`, `max-pages`, `fail-under`, `psi-api-key`, `output-dir`. Outputs: `score`, `critical`.

## Use it from Claude Desktop, ChatGPT or Cursor (MCP)

```json
{
  "mcpServers": {
    "seo-autopilot": { "command": "npx", "args": ["--yes", "github:cptiwari20/seo-autopilot", "mcp", "--out", "/path/to/your/site/seo"] }
  }
}
```

The server can read your saved reports, audit a site, find keyword ideas, check authority and compare content. Every tool is read-only.

## What it checks

- **Crawling and indexing:** HTTPS and redirects, www vs non-www, robots.txt, XML sitemap (missing, stale or incomplete), broken internal and outbound links, redirect chains, soft 404s, orphan pages, click depth, noindex, internal PageRank, temporary redirects, sign-in and cart pages open to indexing, unfilled template links, CSS or JavaScript blocked from Googlebot, a domain that forwards elsewhere.
- **International:** hreflang codes, return links, self references, x-default, broken alternates.
- **On-page:** titles, descriptions, H1, canonical, viewport, lang, Open Graph, image alt text, mixed content, favicon, heading order, generic link text.
- **Content:** thin pages, missing about / contact / privacy / terms.
- **Structured data:** JSON-LD that does not parse, Organization and `sameAs`, Article author and dates, fields Google requires for each rich result.
- **AI search:** whether content exists without JavaScript (ChatGPT, Claude and Perplexity crawlers do not run it), whether robots.txt or the firewall blocks OAI-SearchBot, PerplexityBot, Claude-SearchBot and others, question-style headings, tables.
- **Performance:** PageSpeed Insights lab scores, real-user Core Web Vitals when available, accessibility, server response time, oversized images, images without dimensions, a lazy-loaded lead image.
- **Tracking and setup:** analytics tag, Search Console and Bing verification, security headers.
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
seo teardown <rival>       How one rival gets found, and what you have no answer to (--site without a config)
seo lint <post.md> ...     Quality gate for Markdown posts (exit 1 on failure)
seo listings [url]         Where this business should be listed, ranked (--type, --industry, --region)
seo submit [site ...]      Fill listing forms in a browser; you confirm each one (--read, --again)
seo visibility             AI engines: mention rate, share of voice, citation gap (paid per call)
seo gsc [Queries.csv ...]  Search Console findings from CSV exports or a service account
seo grow                   Track several sites towards a goal and learn from every change (--read, --daily, --add)
seo check [domain ...]     Search Console through your signed-in browser, no API key (--read to analyse)
seo logs <access.log ...>  Crawler activity and AI-assistant referrals from server logs
seo index                  Google index status per page, and which to request by hand
seo impact                 Did each change work? (--add <url> "what changed" records one)
seo ga4                    Google Analytics: channels, search landing pages, AI assistants
seo optimize <page> <rival> ...  Compare a page or draft with pages that already rank
seo indexnow [url ...]     Tell Bing, Yandex and others what changed (--setup, then --yes to send)
seo issues                 One GitHub issue per finding (lists them; --yes to create)
seo mcp                    MCP server for AI assistants
seo vet <domain> ...       Check a site before pitching or listing on it
seo init [url]             Wire up a repository
```

Options: `--max-pages N`, `--out DIR`, `--no-psi`, `--no-external`, `--json`, `--runs N`, `--engines claude,perplexity`, `--yes`, `--fail-under N`, `--verify`.

## Where to get listed

```bash
npx github:cptiwari20/seo-autopilot listings https://yoursite.com
```

It reads the homepage, guesses the business type, industry and region, and picks from about 120 directories, review sites and marketplaces. A dentist in Texas and an AI tool get different lists. If the guess is wrong, correct it: `--type local --industry health --region us`.

`LISTINGS.md` puts five sites first. Order comes from fit with the business, then the site's reputation (its Tranco popularity rank), link type and cost. App marketplaces that need an integration you may not have are kept in their own section. Paste a profile URL into `seo/listings.json` once it is live, and the next run checks that it links to you and whether that link is followed or nofollow.

In Claude Code, the **`listing-finder`** agent does the whole job: ask "where should this business be listed?" It checks the guess against the real site, searches for niche directories and the ones your competitors use, vets each with `seo vet`, and adds them through `seo/listings-extra.json`. It never creates accounts, submits anything or buys links.

### Fill in the forms

```bash
npx github:cptiwari20/seo-autopilot submit            # the best five not done yet
npx github:cptiwari20/seo-autopilot submit "Clutch"   # one site, by name or by the address of its form
```

A Chrome window opens. For each site the form is filled in from your company details, and a review page shows every answer, what it could not answer, and a picture of the form. Change what you like, then press **Confirm and submit**. Nothing is sent before that, and each confirmation sends one form.

- Terms, promises and newsletters are never ticked for you. Passwords, sign-ins and CAPTCHAs are yours, in the form tab.
- Facts it does not know are left empty, not guessed.
- Your name, email and phone are kept in `~/.seo-autopilot/contact.json` on your computer, not in the repository. The window has its own Chrome profile in the same folder, so sign-ins last and your everyday Chrome is untouched.
- A site already submitted is not sent again unless you add `--again`.
- Many large directories need an account first: sign in in the form tab, go to the form, and press "Read the form again". Some sites may refuse a browser that is controlled by a program; submit those by hand and press "I submitted it myself".

In Claude Code, the **`listing-submitter`** agent also writes the answers each form asks for, checks them, and then opens the review window for you. Needs Google Chrome.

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

For automatic Search Console access, create a Google service account, add its email as a user on the property, and set `GOOGLE_APPLICATION_CREDENTIALS` to the key file. Logs can be Apache or Nginx combined format, or JSON lines from Cloudflare or Vercel. Add `--verify` to check Googlebot, Bingbot, OpenAI and Perplexity visits against the addresses those companies publish, since anyone can fake a crawler's name.

With the service account set, three more commands work: `seo index` (needs full access to the property), `seo impact`, and `seo ga4` (add the account as a Viewer in GA4 and set `ga4Property`).

These Google integrations follow the public API documentation and are tested with recorded-style responses. They have not yet been run against a live property, so compare the first report with Google's own screens.

## Did it work?

Record a change on the day it goes live, then let the tool measure it:

```bash
seo impact --add https://yoursite.com/pricing "Rewrote the title around invoice software"
seo impact
```

It compares the same number of days before and after for that page, and shows how the whole site moved over the same days. It says "too little data" or "mixed" rather than claim a win it cannot support, and points out when two changes to one page overlap.

## Tell search engines what changed

```bash
seo indexnow --setup    # creates the key file; deploy it
seo indexnow            # lists new and changed pages from your sitemap
seo indexnow --yes      # sends them
```

IndexNow reaches Bing, Yandex, Seznam and Naver. Google does not take part and has no indexing API for ordinary pages, so `seo index` prepares that list for you to request by hand.

## Grow several sites and learn from the results

`seo grow` runs a loop: read the numbers, make one change per page, judge it, and let the results decide what comes next. It reads Search Console through your signed-in browser, so it needs no API key.

Make a private folder with a `portfolio.json`:

```json
{
  "goal": { "clicksPerDay": 1000, "by": "2027-06-30", "site": "example.com" },
  "sites": [{ "domain": "example.com", "ignore": ["a name people confuse with yours"] }, { "domain": "example.org", "paused": "watch only" }]
}
```

```bash
seo grow                  # the addresses to open and one read-only script
seo grow --read           # stores the numbers and writes GROWTH.md
seo grow --add https://example.com/guide "Put the answer in the title" --type title
```

- **One change per page at a time.** A second change to a page under test is refused, because neither could be judged.
- **Judged against the rest of the site.** If everything rose, the change does not get the credit. Small differences are reported as "no clear change".
- **It learns slowly on purpose.** Each kind of change starts with the same weight, and only finished 28-day tests move it.
- **It says when a goal is not on pace,** and the weekly growth it would take.

## Check and fix every site in Search Console

No API key and no service account. In Claude Code, with a browser that is signed in to Search Console (for example through Claude in Chrome), say **"check my Search Console and fix every site"**. The `search-console-fix` skill:

1. reads performance, page indexing, sitemaps and Core Web Vitals for each property, without changing anything there;
2. opens every page Google left out to see what is wrong with it today;
3. finds the searches none of your pages answer;
4. fixes the code and writes the missing articles in each site's repository;
5. opens one pull request per repository. You merge.

You can also run the two halves by hand, with any browser:

```bash
seo check example.com      # prints the pages to open and read-only scripts to run there
seo check --read           # turns the saved results into seo/CHECK-example.com.md
```

Submitting sitemaps and pressing "Validate fix" stay with you.

## Positioning and conversion (software products)

Ranking is only worth something if visitors sign up. For software with a self-serve signup, the skill also applies the method in Wes Bush's [*The Product-Led Playbook*](https://productled.com/book/playbook/why-this-book-exists), summarised in [`references/product-led.md`](skills/seo-autopilot/references/product-led.md). The agent drafts an "obvious choice" statement and an ideal-user profile, audits the homepage offer (result, advantage, assurance, five sections, one clear call to action), the steps from signup to first value, and the pricing page. It keeps a six-step funnel scorecard in `seo/PRODUCT-LED.md`, and spends each weekly run on the steepest drop. If traffic is fine but signups are not, it fixes pages instead of writing more posts. The segment, ideal user, free plan and prices stay your decisions. It never invents results, proof or prices.

## The content quality gate

`seo lint` fails a post unless it has a named author, a stated original contribution, at least 700 words, question-style headings, a direct answer opening every section, three outside sources, two internal links, a risks-and-limitations section, no placeholder text, under 40% overlap with any other post, no self-ranking "best of" list, no padded FAQ, and no more posts in the same week than `maxPostsPerWeek`. These are the traits of pages that get cited, and the opposite of the scaled content Google's spam updates remove. Add it to CI to block low-quality drafts.

## What it does not do

- **It cannot guarantee a top ranking.** Nothing can. It removes what holds a site back and does the work that compounds; rankings follow over months.
- **It does not report Moz DA, Ahrefs DR or Semrush Authority Score.** Those are private scores that Google does not use. It reports the free signals that exist and does not invent a number.
- **It does not submit a listing without your confirmation, or create accounts.** `seo submit` fills each form in and waits for you to press confirm. Accounts, passwords and legal agreements stay with you.
- **It does not publish.** Its work ends at a pull request.
- **Keyword ideas have no search volumes by default.** Set `KEYWORDS_EVERYWHERE_API_KEY` (paid credits, up to 100 phrases per run) to add estimates, or use your own Search Console data. The volume lookup is not yet tested with a live key.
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
  "postsPerRun": 1,
  "expect": "Your Brand",
  "trackKeywords": ["invoice software"],
  "ga4Property": "123456789"
}
```

The last three are optional. `expect` stops the audit if the homepage does not mention your brand, which protects against auditing a parked or wrong domain. `trackKeywords` picks the queries whose positions are kept in history.

Leave `keywords`, `competitors` and `prompts` empty and the agent fills them in on its first run.

## How it compares

Several projects share the name or the idea. Checked against their READMEs on 29 December 2026:

| Project | What it is | Choose it when |
|---|---|---|
| **cptiwari20/seo-autopilot** (this one) | CLI, Claude Code skill, GitHub Action and MCP server for any site | You want one command, one weekly pull request, and listings and AI visibility included |
| [dqhieu/gsc-seo-autopilot](https://github.com/dqhieu/gsc-seo-autopilot) | Claude Code skill built on Search Console and Keywords Everywhere MCP servers | You already have search data and mainly want blog posts |
| [yan-labs/yan-skills](https://github.com/yan-labs/yan-skills) | Large skill collection, documented in Chinese, covering site building, backlinks and growth | You want a wider toolkit for running small sites |
| [hieunc229/emdash-plugin-seo-autopilot](https://github.com/hieunc229/emdash-plugin-seo-autopilot) | Admin plugin for the EmDash CMS, with paid data | Your site runs on EmDash |
| [tentacl-ai/seo-autopilot](https://github.com/tentacl-ai/seo-autopilot) | Self-hosted Python service for many client sites, with mailed reports | You run an agency and want a server |
| [bishal-paul-git/seo-autopilot](https://github.com/bishal-paul-git/seo-autopilot) | Node CLI and GitHub workflows with 38 agents and optional auto-merge | You want daily jobs and hands-off publishing |
| [DiamondInternet/autopilot-seo](https://github.com/DiamondInternet/autopilot-seo) | Hosted web app; the source is not published | You prefer a website to a tool you run |

The npm package called `seo-autopilot` is a different project. Install this one from GitHub, as shown above.

## Contributing

Bug reports and pull requests are welcome: see [CONTRIBUTING.md](CONTRIBUTING.md). Changes are listed in [CHANGELOG.md](CHANGELOG.md).

## Development

```bash
npm install
npm test
node bin/seo.js run https://example.com
```

Requires Node 20 or newer.
