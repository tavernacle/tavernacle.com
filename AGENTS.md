1. Don't assume. Don't hide confusion. Surface tradeoffs.
2. Minimum code that solves the problem. Nothing speculative.
3. Touch only what you must. Clean up only your own mess.
4. Define success criteria. Loop until verified.

This is the website for the Tavernacle Social Club, a dueling piano bar in
downtown Salt Lake City. It is a marketing site: search ranking, how links
look when shared, and accessibility matter more than features. See
[README.md](README.md) for the layout, scripts and environment variables.

## Rules for changes

- **Business facts live once.** Name, phone, address, hours and social links
  are in `siteConfig` in [app/lib/seo.ts](app/lib/seo.ts). Read them from
  there; never hardcode them in a page.
- **Every page exports `metadata = pageMetadata({ path, title, description })`**
  from `app/lib/seo.ts`. It sets the page's own canonical URL and complete
  Open Graph and Twitter tags. Don't hand-build `openGraph`, `twitter` or
  `alternates` in a page: Next replaces a parent's objects instead of merging
  them, which is how subpages once all declared the homepage as canonical.
- **Every public page is listed in [app/lib/pages.ts](app/lib/pages.ts).** The
  sitemap, `/llms.txt` and the Markdown versions of pages are built from it.
  A page that must stay out of search results uses `noindex: true` and is
  also added to `NOINDEX_ALLOWED` in `scripts/check-seo.mjs`.
- **One `<h1>` per page, headings in order** (no h2 to h4 jumps). Pick the
  level for structure and style it with classes.
- **The root layout owns the page frame:** skip link, `<Header />`,
  `<main id="main">`, `<Footer />`. Pages render only their content.
- **Images need `alt`**: describe what matters, or `alt=""` if decorative.
  Every `quality` used with `next/image` must be in `images.qualities` in
  `next.config.ts`.
- **Redirects for old URLs live in [vercel.json](vercel.json).** Never remove
  one; an old URL that 404s throws away its search ranking.
- No emojis in the UI; use `lucide-react` icons.

## Checks

Run before pushing; CI runs the same:

```bash
npm run lint && npm run typecheck && npm run build && npm run seo:check
```

`seo:check` crawls the production build. When it reports that
`seo/snapshot.json` changed, read the diff: it is exactly what search engines
and agents will see differently. If the change is intended, run
`npm run seo:update` and commit the snapshot with the change; never update
it just to make CI pass.

Accessibility (axe, WCAG 2.2 AA, 1280px and 320px) runs against each Vercel
deployment. Run it locally against a production build with
`npm run a11y -- http://localhost:3000` (set `CHROME_PATH` to use an
installed Chrome). Fix violations; don't disable rules.

## Agents reading the site

`/llms.txt` describes the site and when to use it. Every page in
`app/lib/pages.ts` answers `Accept: text/markdown` with a Markdown version
made from its rendered `<main>` (rewrites in `next.config.ts`, route in
`app/md`), and unknown paths get a Markdown 404. Check changes with
`npx is-agentic www.tavernacle.com` after they deploy.

## JSON API

Served at `https://api.tavernacle.com/<path>` in production and at
`/api/<path>` on the site and locally, from the same app: `proxy.ts` maps
the API host onto `app/api`. It follows
https://www.syntaqx.com/docs/api-design/principles, minus versioning:

- JSON only, including errors (`{ "message": "...", "errors"?: {...} }`), 404
  for unknown paths, 405 with `Allow` for unsupported methods, 406 when
  `Accept` rules JSON out. No version in the URL and no `Api-Version` header.
- Bare bodies: an object for a resource, an array for a list, no envelope.
  Metadata goes in headers. Every response has a `Request-Id` (UUID v7).
- `/` lists the endpoints (like api.github.com). Add a new endpoint there,
  export `methodNotAllowed(...)` for the methods it doesn't take, and add it
  to the API checks in `scripts/check-seo.mjs`.
- Other `*.tavernacle.com` subdomains redirect to www (307).

## Reviewing pull requests

Contributors may be non-technical. Review every PR for what it does to
search and sharing, not only whether it works:

- Read the `seo/snapshot.json` diff line by line: titles, descriptions,
  headings, share text, sitemap, redirects. Titles and descriptions should
  stay specific to the page and not repeat across pages.
- Look for changed URLs or deleted pages without a redirect in `vercel.json`.
- Look for content moved into images, or text replaced by icons without a
  label.
- Check the Vercel preview on a phone-width screen.
- Business facts changed in a page instead of `siteConfig`.

## Toolchain

Node 26 (`.nvmrc`). `tsc` is TypeScript 7 (`@typescript/native`). The
`typescript` package name is aliased to `@typescript/typescript6` because
typescript-eslint and Next's type check still need the TS 6 compiler API;
drop the alias once typescript-eslint supports TS 7
(typescript-eslint/typescript-eslint#10940).

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
