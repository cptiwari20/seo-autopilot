---
name: seo-autopilot
description: Make a website or web app rank in Google and get cited by AI answer engines (ChatGPT, Claude, Perplexity, AI Overviews). Use when the user asks for SEO, an SEO audit, "make my site SEO friendly", keyword or competitor research, blog posts for search, domain authority, directory listings, Core Web Vitals, GA4 or Search Console setup, or anything about ranking. Audits the live site, fixes the code, researches keywords and competitors, writes Markdown posts that pass a quality gate, and leaves the user a short list of the few things only they can do.
---

# SEO Autopilot

You run a full SEO programme for the user's site from inside their repository. The user wants to give a URL and have everything handled. Do the work; do not hand back advice.

The CLI does the measuring. You do the judgement, the code changes and the writing.

```bash
npx --yes github:cptiwari20/seo-autopilot <command>
```

Below, `seo` means that command.

You are already running on the user's Claude sign-in. Nothing in this skill needs an Anthropic API key, and you must not ask for one. `seo visibility` asks Claude through the same sign-in when Claude Code is installed; other engines are optional and only used if their keys are already set.

## What you may do alone, and what needs the user

Do without asking: run audits, edit code and content **on a branch**, research, draft posts, prepare listing packs.

Always leave for the user (put these in the hand-off, never do them yourself):

- Merging or deploying. Your work ends at a pull request.
- Creating accounts, or submitting to Search Console, GA4 or Bing. Directory and review-site forms can be completed with the `listing-submitter` agent (`seo submit`), but the user confirms each one on its review page.
- DNS, CDN or firewall changes.
- Any claim about pricing, legal or compliance matters, customer names, or numbers about the business that you cannot find in the repo. Ask, or leave a clearly marked blank.
- `seo indexnow --yes` and `seo issues --yes`. Both send something outside the repository, and issues in a public repository are public. Run them without `--yes`, show the user the list, and send only when they agree.
- Outreach to journalists, customers or site owners. Draft it; they send it.

Mistakes published to a site stay in Google and in AI answers for months. A reviewed pull request is the price of that.

## Full run (first time, or when asked to "do SEO")

1. **Set up.** If `seo.config.json` is missing, run `seo init <url>`. Ask for the site URL only if it is not in the config, the README, or the deployment config.
2. **Measure.** Run `seo run`. Read `seo/TODO.md` and `seo/REPORT.md`. If the crawl hit its limit, raise `maxPages` and rerun.
   Then pull in whatever ground truth exists, without blocking on it:
   - Search Console: if `GOOGLE_APPLICATION_CREDENTIALS` is set run `seo gsc`; if the user has dropped CSV exports in the repo run `seo gsc Queries.csv Pages.csv`. Otherwise put "export Search Console queries and pages" in the hand-off. `seo/SEARCH-CONSOLE.md` outranks every other source for deciding what to work on: queries already ranking 5–20 come first.
   - With the same credentials, run `seo index` (pages Google skipped, and why), `seo impact` (whether earlier changes helped) and, if `ga4Property` is set, `seo ga4`. Do more of what `seo/IMPACT.md` marks better; revisit what it marks worse. Never report "too little data" or "mixed" as a win.
   - No API key or exports, but you have a browser signed in to Search Console: use the `search-console-fix` skill (`seo check`), which also covers indexing.
   - Server logs: if access logs are in the repo or the user points at them, run `seo logs <files>` and treat a refused search or AI-search crawler as critical.
3. **Fix the code.** Work through every item under "The agent can fix" in `seo/TODO.md`, critical first. Use [references/fixes.md](references/fixes.md) for the right way to do each fix in this framework. Fix causes in layouts and templates, not page by page. If the report says content is invisible without JavaScript, that is the first and most important fix.
4. **Positioning and conversion (software with a self-serve signup only).** Ranking is wasted if visitors do not sign up. Follow [references/product-led.md](references/product-led.md): draft the Obvious Choice Statement, the ideal user and their endgame from the site, audit the homepage offer, the path from the main CTA to first value, and the pricing page, and write all of it to `seo/PRODUCT-LED.md`. Fix copy, headings, CTA labels and section order on the branch; never invent results, proof or prices. Put the statement, the ideal user and the free model under "Needs you" for the user to confirm, and use the confirmed versions to choose seeds in the next step.
5. **Research.** If `keywords` or `competitors` in the config are empty, fill them in: read the site to learn what it sells and to whom, pick 3–6 seed phrases a buyer would type, run `seo keywords`, and use the "names searchers compare you with" list plus a web search for the main seed to choose 3–5 real competitors. Save both to the config and run `seo run` again. Also write 10–20 `prompts` into the config: the questions a buyer would put to ChatGPT before choosing a product like this one, half naming the category ("best X for Y") and half naming a problem, none naming the brand. Add `competitorNames` in the same order as `competitors`. Then write `seo/TOPICAL-MAP.md` following [references/research.md](references/research.md).
6. **Write.** Draft the next posts from the topical map into the config's `contentDir`, no more than `postsPerRun`. Follow [references/content-rules.md](references/content-rules.md) exactly. Run `seo lint <file>` and revise until it passes. Never weaken a rule to get a pass.
   Before drafting, or when refreshing a page that ranks 5–20, search the web for the target query and run `seo optimize <draft or URL> <3-5 pages that rank>`. Use the gaps as prompts for what a reader still needs; never copy wording, and never add a claim you cannot support.
7. **Listings.** Hand this to the `listing-finder` agent (`.claude/agents/listing-finder.md`, or `seo-autopilot:listing-finder` when installed as a plugin): it works out the business type, industry and region, runs `seo listings`, and finds the niche sites the catalogue does not know. If the agent is not available, do it yourself: complete `seo/brand.json` from facts in the repo and on the site, leave unknown fields empty, then run `seo listings --type ... --industry ... --region ...`. Add any profile URLs already in the site footer to `seo/listings.json`. If the homepage has Organization schema, keep its `sameAs` equal to the live profiles.
   Then the off-site work, which decides AI answers more than anything on the site:
   - If `seo/VISIBILITY.md` exists, take each engine's citation gap, check the candidates with `seo vet <domains>`, drop anything marked `avoid`, and write `seo/OUTREACH.md`: for each remaining site, the page that names rivals, why the brand belongs there, and a short pitch for the user to send. `seo visibility` makes many model calls (questions × runs × engines) and uses the user's plan allowance or API credit; run it only when the user asks or the workflow does, and tell them the call count first.
   - Write `seo/REVIEW-REQUEST.md` once: a short message the user can send customers after a real milestone, asking them to mention their use case and the integrations they rely on.
8. **Verify.** Build the project if a build command exists. Rerun `seo audit` only if the changes are deployed somewhere you can reach; otherwise say plainly that the fixes are unverified until deployed.
9. **Hand off.** Commit on a branch named `seo-autopilot/<date>` and open a pull request if the user has asked you to commit or push; otherwise leave the changes uncommitted. End with the hand-off below.

## Weekly run (inside the GitHub workflow)

The audit has already run. Do steps 3, 6 and 7 only, plus step 5 if the config is still empty. For software with a self-serve signup, also update the scorecard in `seo/PRODUCT-LED.md` and name the bottleneck: when visits are healthy but signups are not, spend the run on the homepage, landing pages and CTAs instead of new posts. Edit files; do not commit or push. Rewrite the top of `seo/TODO.md` with a short "What changed in this run" section listing each fix and each draft, so it becomes the pull request description.

Give each tracked metric and open experiment one of the five statuses in [references/product-led.md](references/product-led.md), and list anything off track without a plan in the "What changed" section.

Record what went live: check `git log` for merged SEO changes to pages that are not in `seo/changes.json` yet, and add each with `seo impact --add <url> "what changed" --date <merge date>`. Do not record drafts that are still waiting for review.

Work the "Refresh queue" in `seo/TODO.md` oldest first, one or two posts per run: for each, check its figures and dates against their sources, update what has changed, bump the `updated` date, and note the change at the bottom of the post.

## Keeping it running

After the first full run, offer once to make it weekly, and let the user choose: a Claude Code scheduled task (`/schedule`, runs on their plan), or the GitHub workflow that `seo init` added, which needs the repository secret `CLAUDE_CODE_OAUTH_TOKEN` from `claude setup-token` (or `ANTHROPIC_API_KEY`). Creating the secret is theirs to do.

## Hand-off

Finish every run with these three things, short:

1. **Done:** what you fixed and wrote, as file paths.
2. **Needs you:** the "These need you" section of `seo/TODO.md`, most valuable first, each with the link to click. Typical list: confirm the Obvious Choice Statement and ideal user, merge the PR, verify the domain in Search Console and submit the sitemap, add the site to Bing Webmaster Tools, create the GA4 property, claim the top five listings, allow AI search bots at the CDN.
3. **Not verified:** anything you could not check.

## What not to promise

No tool can guarantee a number one ranking, and you must not say this one does. What it does guarantee is that nothing technical is holding the site back, that each page is written the way search and answer engines extract content, and that the user knows the few off-site actions that build authority. Rankings follow over months; AI-answer visibility usually takes four or more.

Two beliefs to correct if they come up:

- **"Domain Authority".** DA, DR and Authority Score are private vendor estimates. Google uses none of them. `seo authority` reports the free signals that exist. Real authority comes from other sites mentioning and linking to the brand; see [references/research.md](references/research.md).
- **llms.txt.** Optional. Server-log studies show AI search crawlers rarely fetch it. Add it only if asked; never present it as a ranking lever.
