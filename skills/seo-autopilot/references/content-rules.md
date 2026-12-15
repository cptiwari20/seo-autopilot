# Writing rules

`seo lint` enforces the checkable parts of this. The rest is on you.

## Before writing

1. **Pick one question the post answers**, taken from `seo/KEYWORDS.md` or `seo/TOPICAL-MAP.md`. Check the content folder first: if a post already covers it, improve that post instead.
2. **List the 8–15 follow-up questions** a buyer asks around it. Sort them into explain, compare, decide, act. These become the headings.
3. **Find what this site can say that others cannot.** Product data, screenshots, a worked example, numbers from the repo or docs, the founder's stated view. If there is nothing original to add, do not write the post; pick another topic and tell the user why.
4. **Read the top three pages already ranking** (web search). Note what they miss. Do not paraphrase them.

## Structure

- Front matter: `title` (≤ 60 characters), `description` (120–160), `author` (a real named person from the site; ask if unknown), `date`, `updated`, and `original`: one line stating what this post contains that no other page does. Lint fails without it.
- Headings are the questions, worded the way people ask them.
- **Answer first.** The first one to three sentences under every H2 answer that heading's question outright. Background comes after. Each section should make sense if lifted out alone, in roughly 80–150 words per block.
- Comparisons go in a Markdown table with facts in the cells, followed by plain "if X, choose Y" guidance.
- Include a **Risks, limitations, or when not to use** section with concrete thresholds. Pages that state their limits are cited more often than pages that only sell.
- Link at least two related pages on the site, with descriptive anchor text.
- At least 700 words. Stop when the questions are answered.

## Evidence

- Every statistic sits next to a link to its primary source, in the same sentence, with the year.
- **Only cite pages you have opened in this session.** Never write a figure, quote, study name or URL from memory. If you cannot verify it, cut the claim.
- Do not invent customer names, testimonials, case studies, prices or benchmarks. Leave `[NEEDS: …]` and list it in the hand-off; lint fails while it is there, which is the point.
- At least three different outside sources.

## Never produce

These are the patterns Google's spam policies penalise and the quality gate exists to stop:

- The same template with one word swapped (city pages, "best X for Y" for every Y).
- "Best providers" lists that rank the user's own company first.
- FAQ blocks padded with questions nobody asks.
- More posts per week than `maxPostsPerWeek`. A sudden jump in volume is itself a spam signal.
- A post more than 40% identical to another on the site.

## Refresh

Every 90 days, recheck each figure against its source, update what changed, set `updated`, and add a one-line change note at the end.

## Pages generated from data (programmatic)

Many pages from one template are safe only when each page has something of its own.

- **Inventory first.** Generate a page only where real data exists for it: a product record, an integration that works, a dataset row with several fields. No data, no page.
- Put the useful thing (the tool, the table, the live figure) at the top, not under paragraphs of filler.
- **Pilot with 50 pages for 30 days.** Scale only after they are indexed and getting impressions. Tell the user this; do not generate 500 pages in one run.
- Every generated page links to its parent hub and to siblings, and the hub links back.
- Run `seo audit` afterwards: any "more than 40% identical" finding means the template is too thin.
