# Research: keywords, competitors, topical map, authority

## Choosing seeds and competitors

A seed is two to four words a buyer would type before they know the brand exists ("invoice software for freelancers", not the product name). Pick 3–6. For software, take them from the confirmed Obvious Choice Statement in `seo/PRODUCT-LED.md`: the segment and the problem make seeds a smaller site can win; head terms owned by category leaders come last. Run `seo keywords "<seed>" "<seed>"`.

A competitor is a site that ranks for those seeds and sells to the same buyer. Take candidates from the "names searchers compare you with" list and from a web search for the main seed. Skip marketplaces, Wikipedia and review sites. Pick 3–5 and run `seo compare`. For the closest one, `seo teardown <rival>` lists the kinds of page they publish and which you have no answer to.

`seo keywords` has no search volumes. If the user has Search Console access, ask for a Performance export (queries, last 3 months): queries where the site already sits in positions 5–20 are the fastest wins, and outrank anything autocomplete suggests.

## seo/TOPICAL-MAP.md

Write it as a table the weekly run can work down:

| Priority | Page to create or improve | Question it answers | Intent | Stage | Why us | Status |
|---|---|---|---|---|---|---|

Rules:

- One central topic, the thing the site sells. Every page must be a clear neighbour of it. A page that widens the site's subject without deepening it weakens the whole site's topical focus.
- Order by intent: **decide** and **compare** pages first (pricing, alternatives, "X vs Y", "best X for [specific buyer]"), then **act** (templates, tools, how-tos tied to the product), then **explain**.
- Take gap topics from `seo/COMPETITORS.md` only where the site has something real to say.
- "Why us" must name the original input: data, a screenshot, a worked example. No entry without one.
- For software, fill **Stage** with the user's stage (Search, Select, Setup, Showcase, Scale; see [product-led.md](product-led.md)). A map without Select and Showcase pages, such as comparisons, pricing and use-case pages that open the product, is unbalanced. Each beginner-level obstacle the user faces deserves a how-to, examples page or template.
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

## Off-site: rules the evidence supports

- **Spread across kinds of site.** Each answer engine leans on different sources (forums, video, press, review sites, reference sites) and the mix changes abruptly. `seo/VISIBILITY.md` shows the current mix per engine; never build the plan around one channel.
- **Review sites matter for "is X good" and "X vs Y" questions**, far less for discovery. Aim for complete, accurate profiles on the four or five that dominate the category and for specific reviews, not for volume.
- **Wikipedia:** never write or pay for an article about the brand. Earn independent press first; neutral editors can then justify one.
- **Link the profiles back:** show real review badges on the site linking to the live profiles, and keep `sameAs` in step.
- **Refresh listings every 90 days.** `seo/LISTINGS.md` marks the ones that are due.
- **Vet before pitching:** `seo vet <domain>` flags sites with link scores but no traffic, and sites that sell links.

## Measuring: what to look at, how often

| Cadence | Look at | Source |
|---|---|---|
| Weekly | Score change, new and resolved issues, crawler refusals | `seo/TODO.md`, `seo/CRAWLERS.md` |
| Monthly | Mention rate and share of voice per engine, citation gap; quick-win queries and click-through | `seo/VISIBILITY.md`, `seo/SEARCH-CONSOLE.md` |
| Quarterly | Branded search volume, returning visitors, leads the user attributes to search or AI | Search Console, analytics, the user |

Analytics undercounts visits from AI assistants; `seo logs` counts them from referrers. Expect four or more months before AI visibility moves. Report trends across runs, never a single reading.
