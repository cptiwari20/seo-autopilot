# How to fix each finding

Fix the template or layout that produces the problem. Read `framework` in `seo.config.json`, then confirm it from the code.

## Content invisible without JavaScript (`js-only`)

The most serious finding. ChatGPT, Claude and Perplexity crawlers do not run JavaScript.

- **Vite / CRA single-page app:** the durable fix is moving public pages to a framework that renders on the server (Next.js, Astro, Remix). That is a migration; propose it and wait for a yes. A stopgap you can ship now is build-time pre-rendering of public routes (`vite-plugin-ssg`, `vite-react-ssg`, `react-snap`).
- **Next.js:** find what forces client rendering: `'use client'` at the top of a page, data fetched in `useEffect`, `dynamic(..., { ssr: false })`. Move data fetching into server components or `generateStaticParams`.
- **Nuxt / SvelteKit:** check `ssr: false` in the config or a route.

## Metadata (titles, descriptions, canonical, Open Graph, viewport, lang)

| Framework | Where |
|---|---|
| Next.js App Router | `export const metadata` / `generateMetadata` in `layout.tsx` and each `page.tsx`. Set `metadataBase`, `alternates.canonical`, `openGraph`, `twitter`. Never hand-write `<head>` tags. |
| Next.js Pages Router | `next/head` in a shared `<Seo>` component |
| Astro | A `<BaseHead>` component in the layout, props per page |
| Nuxt | `useSeoMeta()` and `useHead()` |
| SvelteKit | `<svelte:head>` in `+layout.svelte`, data from `+page.ts` |
| Hugo / Jekyll / Eleventy | Head partial reading front matter |
| Static HTML | Edit each file's `<head>` |

Titles: unique, 30–60 characters, topic first, brand last. Descriptions: 120–160 characters, say what the visitor gets. Canonical: absolute, self-referencing, one consistent host and trailing-slash style. One H1 per page.

Open Graph image: 1200×630. In Next.js use `opengraph-image.tsx`; otherwise a static file in `public/`.

## robots.txt and sitemap

- Next.js: `app/robots.ts` and `app/sitemap.ts`. Astro: `@astrojs/sitemap`. Nuxt: `@nuxtjs/sitemap`. SvelteKit: a `sitemap.xml/+server.ts` route. Static: generate at build.
- The sitemap lists only final, 200-status, indexable, canonical URLs, each with `lastmod` taken from real modification dates.
- robots.txt ends with a `Sitemap:` line.
- Allow search and answer crawlers: Googlebot, Bingbot, OAI-SearchBot, ChatGPT-User, PerplexityBot, Claude-SearchBot, Claude-User. Whether to block training-only bots (GPTBot, ClaudeBot, Google-Extended, CCBot) is the user's decision; leave existing rules for those alone and mention it in the hand-off.
- A `Disallow: /` left over from staging is a critical bug. Remove it.

## Structured data

Emit JSON-LD from data with `JSON.stringify`, in the server-rendered HTML.

- **Homepage:** `Organization` (or `LocalBusiness`, `SoftwareApplication`) with `@id`, `name`, `url`, `logo`, `description`, `sameAs` (every official profile), plus `WebSite`.
- **Articles:** `BlogPosting` with `headline`, `author` (a `Person` with `name` and `url`), `datePublished`, `dateModified`, `image`, `mainEntityOfPage`.
- **Products / pricing:** `Product` or `SoftwareApplication` with `offers`, only with real prices.
- **Breadcrumbs:** `BreadcrumbList` on nested pages.
- Mark up only what is visible on the page. No invented reviews or ratings; that earns a manual penalty.

Schema helps engines identify the brand. It does not by itself produce AI citations; do not oversell it.

## Links and structure

- **Broken links:** fix the link, restore the page, or add a permanent redirect in the framework's redirect config.
- **Links to redirects:** point them at the final URL.
- **Orphans and deep pages:** add them to a hub, listing or related-content block. Every page within three clicks of the homepage.
- **Soft 404:** the not-found route must return status 404 (`notFound()` in Next.js; `404.astro`; host config for static sites).
- **Trust pages:** if about, contact, privacy or terms are missing, create the page shell and footer link; ask the user for the legal text rather than inventing a privacy policy.

## Duplicate, competing and off-topic pages

- **Near-duplicates (over 40% identical):** the mark of templated content. Merge into one page and redirect the rest, or rebuild each around data only that page has. Never fix it by rewording.
- **Pages competing for one topic:** decide which page owns the query. Give the other a different intent (comparison vs how-to vs pricing) or merge it in and redirect.
- **Off-topic pages:** the report estimates distance from the site's core subject from page text. Ignore legal and contact pages. For the rest: connect it to the core topic, or prune it. A page nobody visits and nobody links to lowers the standing of every other page; removing it is a fix, not a loss. Check `seo/SEARCH-CONSOLE.md` before deleting anything, and redirect anything that has links or clicks.
- **URLs with query parameters:** canonical to the clean URL; noindex sort and filter variants; keep them out of the sitemap.
- **Internal links worth adding:** `seo/REPORT.md` lists related pages that do not link to each other. Add the link inside a sentence, with anchor text that names the target's topic. Internal links are the one authority lever fully under the site's control.

## Passages

- **Question headings without a direct answer:** rewrite the first paragraph under each as a one-to-three sentence answer that makes sense with the heading removed.
- **Figures without a source:** link each figure to its primary source in the same sentence. If the source cannot be found, remove the figure.
- **No author:** add a real author with a bio page and `Person` schema (`name`, `url`, `worksFor`, the person's own `sameAs`). Never invent an author.

## Entity

- Organization needs a stable `@id` that other schema blocks reference.
- `sameAs` holds third-party profiles of the same entity only. The company's own URL does not belong in it, and a company URL in a Person's `sameAs` tells engines the company site is that person's personal site.
- The one-sentence description of the brand must be identical in `seo/brand.json`, the homepage, the About page, Organization schema and every listing.

## Images and speed

- Every `<img>` has `alt`; decorative images use `alt=""`. Set `width` and `height` to stop layout shift.
- Use the framework image component (`next/image`, Astro `<Image>`), modern formats, lazy-load below the fold, and preload the largest above-the-fold image.
- Targets: LCP ≤ 2.5 s, INP ≤ 200 ms, CLS ≤ 0.1. Usual causes in order: unoptimised hero image, render-blocking third-party scripts, too much client JavaScript, web fonts without `font-display: swap`.

## Analytics and verification

You can add the tag; the user must create the property.

- Add GA4 through the framework's supported route (`@next/third-parties/google`, Partytown in Astro) reading the ID from an env var such as `NEXT_PUBLIC_GA_ID`, rendering nothing when it is unset. Tell the user to create the property and set the variable.
- Search Console and Bing verification: add meta tags that read from env vars, or tell the user to verify by DNS, which also covers subdomains.
- If the site serves the EU or UK, analytics needs a consent banner. Say so; do not silently add tracking.
