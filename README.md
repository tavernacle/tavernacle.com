# Tavernacle Social Club Website

The official website for The Tavernacle Social Club — a dueling piano bar and live music venue in downtown Salt Lake City. Built with Next.js (App Router) and deployed on Vercel.

## Getting started

```bash
npm install
npm run dev      # dev server on http://localhost:3333
npm run build    # production build
npm start        # serve the production build
npm run lint       # eslint
npm run typecheck  # TypeScript 7 (tsc --noEmit)
npm run seo:check  # crawl the production build for SEO regressions (run after build)
npm run seo:update # accept intended SEO changes into seo/snapshot.json
npm run a11y -- <url> # axe accessibility check of a running site
```

The exact toolchain and versions live in [`package.json`](package.json) — treat it as the source of truth rather than duplicating version numbers here.

## Project layout

```
app/
  layout.tsx           # Root layout, global metadata + structured data
  page.tsx             # Homepage
  <route>/page.tsx     # about, contact, faq, menu, schedule, shows, venues, privacy, terms
  api/                 # JSON API: api.tavernacle.com in production, /api locally (see AGENTS.md)
    route.ts           # Endpoint index
    healthz/           # Health check
    events/            # Upcoming events from Google Calendar (route.ts + revalidate/)
  components/          # Shared UI (Header, Footer, Calendar, ...)
  lib/
    seo.ts             # Site config, pageMetadata() helper, JSON-LD schema generators
    pages.ts           # Public pages: feeds the sitemap, /llms.txt and Markdown versions
    markdown.ts        # Markdown versions of pages and /llms.txt
    venue-images.ts    # Venue image manifest
  sitemap.ts           # Generated /sitemap.xml
  llms.txt/            # /llms.txt for AI agents
  md/                  # Markdown versions of pages (Accept: text/markdown)
proxy.ts               # Routes api.tavernacle.com to app/api; other subdomains redirect to www
public/                # Static assets (images, robots.txt, ads.txt)
scripts/               # Build/maintenance scripts (image optimization, SEO and a11y checks)
seo/snapshot.json      # What search engines see per page; changes show up in PR diffs
```

## Single source of truth

To avoid drift, canonical business details are defined once and reused everywhere:

- **Business info** (name, phone, address, hours, social links, rating) — [`app/lib/seo.ts`](app/lib/seo.ts) (`siteConfig`). Update it there; pages and structured data read from it.
- **Events** — pulled live from Google Calendar via `app/api/events`.

Avoid hardcoding phone numbers, hours, or capacities into individual pages or this README.

## Pages, SEO and accessibility

Every page exports `metadata = pageMetadata({ path, title, description, ... })` from [`app/lib/seo.ts`](app/lib/seo.ts). It sets the page's own canonical URL and complete share tags; Next replaces rather than merges a parent's `openGraph`/`twitter` objects, so pages must not build their own. A new public page also goes in [`app/lib/pages.ts`](app/lib/pages.ts), which feeds the sitemap, `/llms.txt` and the Markdown version of each page. Agent and contributor guidance lives in [`AGENTS.md`](AGENTS.md).

CI enforces this. `npm run seo:check` fails on broken pages or links, wrong canonicals, missing titles, descriptions or share tags, accidental `noindex`, pages missing from the sitemap, images without alt text and invalid structured data. It also fails when what search engines see (titles, descriptions, headings, sitemap, redirects) differs from [`seo/snapshot.json`](seo/snapshot.json): if the change is intended, run `npm run build && npm run seo:update` and commit the snapshot, so the PR diff shows the change. After each Vercel deployment, the Accessibility workflow runs axe (WCAG 2.2 AA) on every page at 1280px and 320px.

## Environment variables

None are required for local development. The following are read at runtime (set them in Vercel or `.env.local` as needed):

| Variable | Used by | Notes |
| --- | --- | --- |
| `GOOGLE_CALENDAR_API_KEY` | `app/api/events` | Required to fetch live events |
| `GOOGLE_CALENDAR_ID` | `app/api/events` | Optional; falls back to the default calendar |
| `DISABLE_CACHE` | `app/api/events` | Set to `true` to bypass the events cache |
| `CRON_SECRET` | `app/api/events/revalidate` | Required in production: Vercel Cron sends it as a bearer token. Without it the endpoint refuses every caller |
| `NEXT_PUBLIC_GA_ID` | `app/layout.tsx` | Enables Google Analytics when set |
| `VERCEL_PROJECT_PRODUCTION_URL` | `layout.tsx`, `sitemap.ts` | Provided automatically by Vercel |

## Deployment

Hosted on Vercel — pushes to the production branch deploy automatically. The production URL and analytics are configured in the Vercel project.

## License

Copyright © The Tavernacle Social Club. All rights reserved. Private commercial project.
