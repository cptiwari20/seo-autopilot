# Product-led growth: turning ranking into signups

Ranking is only worth something if the visitor signs up. This reference applies Wes Bush's *The Product-Led Playbook* ([productled.com/book/playbook](https://productled.com/book/playbook/why-this-book-exists)) to the parts of a SaaS business an agent can reach: positioning, the homepage, landing pages, the signup path, the pricing page, content and the weekly measurement loop. The summaries are ours; read the book for the full method.

Use it for any site that sells software with a self-serve signup (`productType` `saas`, `ai`, `dev-tool`, `extension`). Skip it for local businesses and shops.

## Order matters

The book's system runs in a fixed order, and so should the work. Fixing a later step while an earlier one is broken wastes the effort. The book's own example is a team that spent a quarter on onboarding when nobody could tell from the homepage what the product did.

1. **Strategy:** which segment the product can be the obvious choice for.
2. **Ideal user:** one user (not the buyer), their endgame, their obstacles.
3. **Free model:** what is free, what is paid, and why.
4. **Offer:** the homepage states result, advantage and assurance.
5. **Onboarding:** the shortest path from homepage to first value.
6. **Pricing:** a public, simple page priced on a value metric.
7. **Data:** a small scorecard that names the one bottleneck.
8. **Process:** a weekly, monthly and quarterly rhythm of experiments.

Steps 1–3 are the user's decisions. Derive a draft from the site, then ask; never invent them. Steps 4–6 are mostly copy and pages the agent can change on a branch. Steps 7–8 shape the weekly run.

## 1. Obvious Choice Statement

Write one line: *We are the obvious choice for [segment] who struggle with [problem].* "The best CRM for real-estate agents" beats "CRM for small businesses". Take it from the site, the README and the best customer stories; put it at the top of `seo/PRODUCT-LED.md` and ask the user to confirm it.

Also record where the company plays: ideal customer, problem, core product, main channel, geography. Then record which moats it competes on, from cost, ease of use, speed, a free tool, no per-seat pricing, integrations (switching cost), network effects such as user templates, community and founder brand.

What it changes:

- **Keywords.** The segment plus the problem gives seeds that a niche player can win ("[category] for [segment]", "[problem] for [segment]"). Head terms owned by category leaders come last.
- **Titles and H1s** name the segment and the result, not the generic category.
- **Comparison and alternative pages** argue the chosen moats with facts.
- **Navigation and messaging** lead with the core product. Secondary products get less weight.
- **Organic search as the main channel** is a distribution moat: depth on one subject beats breadth.

## 2. Ideal user and endgame

The user is the person who works in the product; the buyer approves the spend. Build pages for the user. The ideal user loves the product as it is today: they use it most, upgrade fastest and give the best testimonials. If the site speaks to three or four user types at once, flag it.

Write a **User Endgame Statement**, one line on the transformation the user gets, such as "Automate your busy work". Then write three outcomes under it: one that **fixes** a present pain, one that **prevents** a fear, and one that **improves** something over time. These become the homepage headline and its benefit bullets.

The book maps the user's journey in five stages. Each one maps to page types:

| Stage | Milestones | Pages that serve it |
|---|---|---|
| Search | Problem aware → actively researching | Explain the root problem in the user's words; answer cost, security, integration and fear-of-change questions; no jargon |
| Select | Visits → signs up | Homepage, pricing, comparisons, alternatives, segment and use-case landing pages |
| Setup | Profile → onboarding | Setup guides, "how to connect [tool]", integration pages |
| Showcase | First strike → key usage | Use-case pages and templates that open straight into the product |
| Scale | Upgrade → advance | Advanced guides, migration guides, community, plan comparison |

Use the table when building `seo/TOPICAL-MAP.md`: every row should name its stage, and a map with no Select or Showcase pages is unbalanced.

## 3. Free model, and content as part of the product

The book's DEEP model splits the user's journey into three levels: a beginner problem almost everyone has, which is free; an intermediate problem most users reach, which is the first paid plan; and an advanced problem few have, which is the top plan. The free level should give a real result within about seven minutes. It should not ask the user to solve an advanced problem first.

The models, and when each fits:

- **Opt-in free trial, no card:** time-limited, typically 7, 14 or 30 days. It works only if users reach value inside the window.
- **Usage-based trial:** a cap on usage rather than time, such as 3 boards or 25 videos. This is the book's favourite.
- **Freemium:** some features free for good. Strong for products tied to a skill; costly for small teams.
- **Card-required trial:** a last resort. It brings fewer signups and usually less revenue overall.
- **Sandbox or interactive demo:** a last resort, or an add-on when time to value is long.
- **Separate free tool:** for when users lack a prerequisite the product needs.

The agent does not choose the model; it reports what the site offers and whether the copy matches it.

What carries straight into SEO is the book's **PCR test**: every obstacle a user hits can be solved by a **P**roduct feature, **C**ontent (an article, examples, a template) or a **R**esource (a calculator, quiz, checklist or directory). Teams reach for features when an article would do. So for each beginner-level obstacle there should be a how-to, an examples page or a template. For each intermediate obstacle there should be a resource worth linking to. This is how a topical map earns its "why us".

## 4. The offer: homepage audit

A visitor decides in seconds whether the product can help them. Copywriting cannot rescue a weak offer, so check the offer itself, using the book's three pillars:

- **Result:** a concrete outcome in time or money. "Better", "faster" and "grow your business" don't count.
- **Advantage:** why it is many times better than the alternative, not slightly better. Every claim must survive "why does that matter?"; ease of use matters only if the alternatives are hard.
- **Assurance:** the top three objections answered with specifics. ROI is answered by a guarantee, setup time by a number of minutes, support by a response time, and security by proof.

Then check the homepage has the book's five sections, in this order:

1. **Hero:** a headline stating the result; one line restating what the product does; **one** primary CTA that names the action ("Ticket my event", not "Sign up"); proof just below it, such as review-site badges, awards or customer count.
2. **Problem:** why the current way fails, including competitors and doing nothing. A sharp, slightly contrary point of view belongs here. It may name rivals, with claims the user can back.
3. **Solution:** how it works, in no more than five steps, restating the result.
4. **Risk reversal:** the reasons people give for not signing up, each answered with a guarantee, reviews, logos, press, counts, an interactive demo or a certification. Put proof beside every section, not in one wall of logos.
5. **Final CTA:** no new content. Answer why now, what they can do right after signing up, whether it is risk-free, and what the next step is.

Also check the primary CTA type. ProductLed's own analysis of 568 B2B SaaS homepages found 50% offered only a demo, 28% only try-before-you-buy and 22% both. Its 2024 survey found 97% of buyers preferred to try first. A demo-only homepage is worth flagging, but treat these as ProductLed's figures, not independent research. Adding a free plan is the user's decision.

Comparison and "[competitor] alternative" pages are where the advantage pillar and the problem section live in search. Answer the objections in FAQs on the pages where they come up.

The agent may rewrite headings, hero copy, CTA labels and section order on a branch. It may not invent results, numbers, guarantees, awards, customer names or testimonials. Where the proof does not exist yet, leave a marked blank and list it under "Needs you".

## 5. The path to first value

The book reports that 40–60% of signups never come back. Count the steps from the homepage CTA to the **first strike**, the first real result in the product, and list them in `seo/PRODUCT-LED.md`. The parts the agent can see and often fix:

- **The signup form:** fewest fields; no card unless the model needs one; SSO where the app supports it.
- **Email verification before first use:** in one of the book's cases, 27% of signups never confirmed their email and so never saw the product. Flag it.
- **Use-case landing pages:** pages such as "make a [thing]" or "[thing] template" whose CTA opens the product with that use case loaded, which the book says roughly halved time to value at Canva. These are also long-tail search pages, and one of the best page types a product-led site can rank for.
- **Integration pages:** one per integration that matters, answering "does it work with my tools?".

Grade each step green (needed now), yellow (needed later, can wait) or red (delete). Changes inside the app go in the hand-off unless the user asked for them.

## 6. Pricing page audit

The book's tests:

- **Public prices.** Prices hidden behind "contact us" read as expensive and slow down buyers. An enterprise "talk to sales" tier is fine.
- **A plan chosen in under five seconds.** Each plan gets a one-line "who it's for, what it lets you do".
- **Value metric first.** Each plan leads with the unit that grows with the value the customer gets (contacts, videos, bookings, revenue processed), then no more than five features. "Everything in [previous plan]" stacks them, and a full comparison table sits below.
- **No cliff.** A jump from free to a large monthly price loses people. Flag it.
- **Consistent CTAs**, with the most popular plan (usually the middle one) highlighted.
- **An anchor:** compare the price with a costlier alternative, such as hiring someone or a rival's fees.
- **A sorted FAQ:** questions everyone asks belong in the page copy, questions some people ask go in the FAQ, and rare questions are cut.
- **Proof matched to the top three objections.**

Never change a price, plan or fee. Report findings in `seo/PRODUCT-LED.md`; copy and layout fixes can go on the branch. "[product] pricing" and "[competitor] pricing" are commercial searches, so the page should be indexable and match its title.

## 7. The scorecard and the one bottleneck

Keep the numbers few. The book's warnings: tracking everything, metrics nobody owns, vanity numbers, and failing to split ideal users from the rest.

Track the funnel in six steps, and add the North Star metric if the user gives one:

| Step | Source |
|---|---|
| Unique visits | Analytics, Search Console clicks |
| Signups (ideal-user signups if known) | Analytics or the app |
| Finished setup | App, from the user |
| First strike | App, from the user |
| Key usage reached | App, from the user |
| Upgraded | Billing, from the user |

Search impressions, rankings and clicks feed the first row; they are inputs, not the goal.

The **steepest drop is the bottleneck**, and the work goes there. In the book's example, a site with 7,300 monthly visitors and 4 signups needed a better offer, not more traffic. When traffic is healthy and signups are not, the next run works on the homepage, landing pages and CTAs, not on more posts. Split the numbers by page cluster and by intent (branded or not, commercial or informational) before drawing a conclusion. Record about four weeks of history before setting a target.

The agent rarely has app data. Ask once for whatever rows the user can share, keep `seo/PRODUCT-LED.md` up to date with what is known, and never guess the missing rows.

## 8. Rhythm

The book runs a weekly, monthly and quarterly cycle. Mapped onto this skill:

- **Every run (weekly):** give each metric and open experiment one of five statuses: on track, trending on track, off track with a plan, off track with no plan, or off track and unreachable. Anything off track with no plan becomes an issue with a root cause in the PR description. Report wins, red metrics and the next three actions.
- **Monthly:** pick **one** focus, a funnel step or a page cluster, and give it most of the work. Run at most five experiments. Each records its hypothesis, metric, starting value, owner, due date, status, result and lesson. A missed date counts as off track.
- **Quarterly:** review the Obvious Choice Statement, the ideal user, the seeds and the topical map. Set three to five goals. Re-audit the homepage offer and the pricing page in depth.

The book says every part of the system goes stale and should be revisited at least once a year.

## What stays with the user

Choosing the segment, the ideal user, the free model and the prices; any claim about results, savings, guarantees or customers; changes inside the app; and sending pricing or customer surveys. Prepare drafts and evidence; the user decides.
