# Research: keywords, competitors, topical map, authority

## Choosing seeds and competitors

A seed is two to four words a buyer would type before they know the brand exists ("invoice software for freelancers", not the product name). Pick 3–6. Run `seo keywords "<seed>" "<seed>"`.

A competitor is a site that ranks for those seeds and sells to the same buyer. Take candidates from the "names searchers compare you with" list and from a web search for the main seed. Skip marketplaces, Wikipedia and review sites. Pick 3–5 and run `seo compare`.

`seo keywords` has no search volumes. If the user has Search Console access, ask for a Performance export (queries, last 3 months): queries where the site already sits in positions 5–20 are the fastest wins, and outrank anything autocomplete suggests.

## seo/TOPICAL-MAP.md

Write it as a table the weekly run can work down:

| Priority | Page to create or improve | Question it answers | Intent | Why us | Status |
|---|---|---|---|---|---|

Rules:

- One central topic, the thing the site sells. Every page must be a clear neighbour of it. A page that widens the site's subject without deepening it weakens the whole site's topical focus.
- Order by intent: **decide** and **compare** pages first (pricing, alternatives, "X vs Y", "best X for [specific buyer]"), then **act** (templates, tools, how-tos tied to the product), then **explain**.
- Take gap topics from `seo/COMPETITORS.md` only where the site has something real to say.
- "Why us" must name the original input: data, a screenshot, a worked example. No entry without one.
- Prefer one product-led asset (a free calculator, checker, template or dataset) over ten articles. Useful tools earn links; articles rarely do.
- Mark each row with the page it should link to and from, so new pages are never orphans and never more than three clicks from the homepage.

## Authority: what it is and how it is built

`seo authority` reports free signals: Tranco rank (real traffic), Open PageRank (link graph, needs a free key), domain age, and whether a Wikidata entity exists.

There are seven kinds of authority and code can only fix some of them:

| Kind | What builds it | Who does it |
|---|---|---|
| Page | Internal links from important pages, short click depth | Agent |
| Topical | Covering one subject completely, pruning off-topic pages | Agent |
| Entity | Same name, description and facts on the site, in schema `sameAs`, and on every profile | Agent prepares, user claims profiles |
| Author | Named authors with bios and credentials | Agent, with facts from the user |
| Site | Links from sites that have real traffic | User, with drafts from the agent |
| Behavioural | People clicking the result and staying | Better titles and pages |
| Earned | Mentions in press, reviews, forums, comparison articles | User |

For AI answers the last row matters most: engines assemble answers largely from third-party pages, so being named on the pages they already cite counts for more than anything on the user's own site.

What to prepare for the user:

- `seo/LISTINGS.md`: the five to ten profiles that fit, with one identical description.
- **Citation gaps:** search the top buying questions, note which third-party pages name competitors but not the user, and list them in `seo/OUTREACH.md` with a two-line pitch each. The user sends them.
- **Review requests:** a short template the user can send to happy customers after a milestone.

Never suggest buying links, link exchanges, private blog networks or paid guest posts. Vet any site before pitching it: it should have real search traffic, cover the same subject, and not sell links openly.
