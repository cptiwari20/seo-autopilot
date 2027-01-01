# Changelog

## Unreleased

### Added
- `seo teardown`: how one rival gets found (kinds of page, schema, files for AI assistants), and what your site has no answer to.
- Weekly round: read a site's `rivals` once a month when looking for a bigger bet.
- `seo grow`: track several sites towards a traffic goal, test every change against the rest of the site, and rank the next work by what has been proven.
- `seo-growth-loop` skill: the daily check, weekly round and monthly review that run `seo grow`.
- `seo check`: read Search Console through a signed-in browser, with no API key, and turn it into a fix list.
- `search-console-fix` skill: check and fix every site in Search Console, with one pull request per repository.

## 0.2.0 (2026-12-29)

### Added
- `seo index`: Google index status per page, reasons, and the ten pages to request by hand.
- `seo impact`: before and after results for each recorded change at 7, 14, 28 and 56 days.
- `seo ga4`: traffic and key events by channel, search landing page and AI assistant.
- `seo optimize`: compare a page or draft with pages that already rank.
- `seo indexnow`: send new and changed pages to Bing, Yandex, Seznam and Naver.
- `seo issues`: one GitHub issue per finding, never opened twice.
- `seo mcp`: read-only MCP server for Claude, ChatGPT, Cursor and others.
- `seo submit`: fill listing forms in a browser, with your confirmation before each one is sent.
- GitHub Action (`action.yml`) with a `fail-under` score.
- `seo gsc`: change against the previous period, possible extra clicks, and tracked keyword positions.
- `seo logs --verify`: check crawlers against their published addresses.
- Keyword volumes through Keywords Everywhere, when a key is set.
- Score history chart in `report.html`.
- `expect` in the config stops an audit of the wrong site.
- New checks: hreflang, broken canonicals, required schema fields, image size and dimensions, lazy-loaded lead image, temporary redirects, blocked CSS and JavaScript, indexable sign-in pages, unfilled template links, placeholder text, heading order, generic link text, security headers, domains that forward elsewhere.

### Changed
- Scores can be lower than in 0.1.0 for the same site, because more is checked.

## 0.1.0 (2026-12-15)

First release: audit, authority, keywords, competitor comparison, content quality gate, listings, AI visibility, Search Console, server logs, Claude Code skill and weekly GitHub workflow.
