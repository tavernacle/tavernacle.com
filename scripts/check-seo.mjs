#!/usr/bin/env node
// SEO and agent-readiness guard. Crawls the built site and fails on regressions.
//
//   npm run build && npm run seo:check     check against seo/snapshot.json
//   npm run seo:update                     accept intentional changes (commit the result)
//   SEO_BASE_URL=https://... npm run seo:check   check a running deployment instead
//
// Hard checks (always fail): broken pages, missing or wrong canonical URLs,
// missing titles/descriptions/share tags, duplicate titles/descriptions, pages
// missing from the sitemap, accidental noindex, broken internal links and
// assets, images without alt text, invalid structured data, robots.txt
// blocking crawlers, and legacy redirects removed from vercel.json. For agents:
// /llms.txt, Markdown versions of every page for `Accept: text/markdown`,
// and a Markdown 404. The JSON API: index, healthz, events, and JSON-only
// errors (404, 405, 406) with a Request-Id.
//
// Snapshot check: titles, descriptions, headings, share text, structured data
// types, sitemap and redirects are recorded in seo/snapshot.json. Any change
// fails until the snapshot is updated, so the PR diff shows exactly what
// changed for search engines.

import { spawn } from "node:child_process";
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";

const SITE = "https://www.tavernacle.com";
const SNAPSHOT = "seo/snapshot.json";
// Pages that are deliberately kept out of search results.
const NOINDEX_ALLOWED = new Set(["/sms-opt-in"]);
const TITLE_MAX = 70;
const DESCRIPTION_MAX = 160;

const update = process.argv.includes("--update");
const errors = [];
const warnings = [];
const fail = (where, msg) => errors.push(`${where}: ${msg}`);
const warn = (where, msg) => warnings.push(`${where}: ${msg}`);

// ---------------------------------------------------------------- helpers

const decode = (s) =>
  s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&");

const text = (html) => decode(html.replace(/<[^>]*>/g, "")).replace(/\s+/g, " ").trim();
const attr = (tag, name) => {
  const m = tag.match(new RegExp(`\\s${name}="([^"]*)"`, "i"));
  return m ? decode(m[1]) : null;
};
const tags = (html, name) => [...html.matchAll(new RegExp(`<${name}\\b[^>]*>`, "gi"))].map((m) => m[0]);
const meta = (head, key) =>
  tags(head, "meta")
    .filter((t) => attr(t, "name") === key || attr(t, "property") === key)
    .map((t) => attr(t, "content"));
const trimSlash = (u) => (u.length > 1 ? u.replace(/\/+$/, "") : u);

/** All page routes under app/ (skipping api, dynamic and private segments). */
function appRoutes(dir = "app", route = "") {
  const routes = [];
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) {
      if (entry === "api" || entry.startsWith("_") || entry.startsWith("[") || entry.startsWith("@")) continue;
      const segment = entry.startsWith("(") ? "" : `/${entry}`;
      routes.push(...appRoutes(full, route + segment));
    } else if (/^page\.(tsx?|jsx?|mdx?)$/.test(entry)) {
      routes.push(route || "/");
    }
  }
  return routes;
}

// ---------------------------------------------------------------- server

async function withServer(fn) {
  if (process.env.SEO_BASE_URL) return fn(process.env.SEO_BASE_URL.replace(/\/$/, ""));
  if (!existsSync(".next/BUILD_ID")) {
    console.error("No production build found. Run `npm run build` first.");
    process.exit(1);
  }
  const port = Number(process.env.SEO_PORT || 4455);
  const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(port)], {
    stdio: ["ignore", "ignore", "inherit"],
  });
  const base = `http://localhost:${port}`;
  try {
    for (let i = 0; ; i++) {
      try {
        await fetch(base + "/robots.txt");
        break;
      } catch {
        if (i > 60) throw new Error("next start did not come up");
        await new Promise((r) => setTimeout(r, 500));
      }
    }
    return await fn(base);
  } finally {
    server.kill();
  }
}

// ---------------------------------------------------------------- checks

async function run(base) {
  const toLocal = (url) => (url.startsWith(SITE) ? base + (url.slice(SITE.length) || "/") : url);
  const statusCache = new Map();
  const status = (url) => {
    if (!statusCache.has(url)) {
      statusCache.set(
        url,
        fetch(url, { redirect: "manual" }).then(
          (r) => r.status,
          () => 0,
        ),
      );
    }
    return statusCache.get(url);
  };

  // robots.txt
  const robotsRes = await fetch(base + "/robots.txt");
  const robots = await robotsRes.text();
  if (robotsRes.status !== 200) fail("/robots.txt", `status ${robotsRes.status}`);
  if (/^\s*Disallow:\s*\/\s*$/im.test(robots)) fail("/robots.txt", "blocks the whole site (Disallow: /)");
  if (!robots.includes(`Sitemap: ${SITE}/sitemap.xml`)) fail("/robots.txt", `must reference ${SITE}/sitemap.xml`);

  // sitemap.xml
  const sitemapRes = await fetch(base + "/sitemap.xml");
  const sitemapXml = await sitemapRes.text();
  if (sitemapRes.status !== 200) fail("/sitemap.xml", `status ${sitemapRes.status}`);
  const sitemapUrls = [...sitemapXml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => trimSlash(decode(m[1])));
  for (const url of sitemapUrls) {
    if (!url.startsWith(SITE)) fail("/sitemap.xml", `URL not on ${SITE}: ${url}`);
  }
  const sitemapPaths = new Set(sitemapUrls.map((u) => (u.startsWith(SITE) ? u.slice(SITE.length) || "/" : u)));

  // pages
  const routes = [...new Set([...appRoutes(), ...sitemapPaths])].sort();
  const pages = {};
  const seenTitles = new Map();
  const seenDescriptions = new Map();
  const internalLinks = new Set();
  const assets = new Set();

  for (const route of routes) {
    const res = await fetch(base + route, { redirect: "manual" });
    if (res.status !== 200) {
      fail(route, `status ${res.status}`);
      continue;
    }
    const html = await res.text();
    const head = html.slice(0, html.indexOf("</head>") + 1 || undefined);
    const expectedCanonical = trimSlash(SITE + (route === "/" ? "" : route));

    const titles = [...head.matchAll(/<title>([\s\S]*?)<\/title>/g)].map((m) => text(m[1]));
    const title = titles[0] ?? "";
    const description = meta(head, "description")[0] ?? "";
    const canonicals = tags(head, "link").filter((t) => attr(t, "rel") === "canonical").map((t) => attr(t, "href"));
    const robotsMeta = meta(head, "robots")[0] ?? "";
    const noindex = /noindex/i.test(robotsMeta);
    const h1s = [...html.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi)].map((m) => text(m[1]));
    const og = {
      title: meta(head, "og:title")[0] ?? "",
      description: meta(head, "og:description")[0] ?? "",
      url: meta(head, "og:url")[0] ?? "",
      image: meta(head, "og:image")[0] ?? "",
    };
    const twitter = {
      card: meta(head, "twitter:card")[0] ?? "",
      title: meta(head, "twitter:title")[0] ?? "",
      image: meta(head, "twitter:image")[0] ?? "",
    };

    if (titles.length !== 1 || !title) fail(route, `needs exactly one non-empty <title> (found ${titles.length})`);
    if (title.length > TITLE_MAX) warn(route, `title is ${title.length} chars; Google truncates around ${TITLE_MAX}`);
    if (!description) fail(route, "missing meta description");
    if (description.length > DESCRIPTION_MAX)
      warn(route, `description is ${description.length} chars; Google truncates around ${DESCRIPTION_MAX}`);

    if (canonicals.length !== 1) fail(route, `needs exactly one canonical link (found ${canonicals.length})`);
    else if (trimSlash(canonicals[0]) !== expectedCanonical)
      fail(route, `canonical is ${canonicals[0]}, expected ${expectedCanonical} (use pageMetadata({ path }))`);

    if (noindex && !NOINDEX_ALLOWED.has(route)) fail(route, `is noindex; only ${[...NOINDEX_ALLOWED].join(", ")} may be`);
    if (!noindex && !sitemapPaths.has(route)) fail(route, "is indexable but missing from app/lib/pages.ts (the sitemap)");
    if (noindex && sitemapPaths.has(route)) fail(route, "is noindex but listed in app/lib/pages.ts (the sitemap)");

    if (h1s.length !== 1 || !h1s[0]) fail(route, `needs exactly one non-empty <h1> (found ${h1s.length})`);

    for (const [k, v] of Object.entries(og)) if (!v) fail(route, `missing og:${k}`);
    if (og.url && trimSlash(og.url) !== expectedCanonical) fail(route, `og:url is ${og.url}, expected ${expectedCanonical}`);
    for (const [k, v] of Object.entries(twitter)) if (!v) fail(route, `missing twitter:${k}`);
    if (og.image) assets.add(og.image);
    if (twitter.image) assets.add(twitter.image);

    // structured data
    const jsonLdTypes = [];
    for (const m of html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)) {
      let data;
      try {
        data = JSON.parse(m[1]);
      } catch {
        fail(route, "structured data (JSON-LD) is not valid JSON");
        continue;
      }
      for (const item of [].concat(data)) {
        jsonLdTypes.push([].concat(item["@type"]).join("/"));
        const walk = (v) => {
          if (typeof v === "string" && v.startsWith(SITE) && /\.(jpe?g|png|webp|avif|gif|svg|ico)$/i.test(v)) assets.add(v);
          else if (v && typeof v === "object") Object.values(v).forEach(walk);
        };
        walk(item);
      }
    }

    // images need alt text (alt="" is fine for decorative images)
    for (const img of tags(html, "img")) {
      if (attr(img, "alt") === null) fail(route, `image without alt text: ${attr(img, "src")?.slice(0, 80)}`);
    }

    // links and head assets
    for (const a of tags(html, "a")) {
      const href = attr(a, "href");
      if (!href) continue;
      if (href.startsWith("/") && !href.startsWith("//")) internalLinks.add(href.split("#")[0].split("?")[0] || "/");
      else if (href.startsWith(SITE)) internalLinks.add(href.slice(SITE.length).split("#")[0].split("?")[0] || "/");
    }
    for (const l of tags(head, "link")) {
      const rel = attr(l, "rel");
      const href = attr(l, "href");
      if (href && /^(preload|icon|apple-touch-icon|shortcut icon|manifest)$/.test(rel ?? "") && !href.startsWith("http"))
        assets.add(href);
    }

    for (const [map, value, label] of [
      [seenTitles, title, "title"],
      [seenDescriptions, description, "description"],
    ]) {
      if (!value) continue;
      if (map.has(value) && !noindex) fail(route, `same ${label} as ${map.get(value)}`);
      else map.set(value, route);
    }

    pages[route] = {
      title,
      description,
      canonical: canonicals[0] ?? null,
      robots: robotsMeta,
      h1: h1s,
      share: { title: og.title, description: og.description, image: og.image },
      structuredData: [...new Set(jsonLdTypes)].sort(),
    };
  }

  for (const link of [...internalLinks].sort()) {
    const s = await status(base + link);
    if (s >= 400 || s === 0) fail("links", `broken internal link ${link} (status ${s})`);
    else if (s >= 300) warn("links", `internal link ${link} redirects (status ${s}); link to the final URL`);
  }
  for (const asset of [...assets].sort()) {
    const url = asset.startsWith("http") ? toLocal(asset) : base + asset;
    if (!url.startsWith(base)) continue;
    const s = await status(url);
    if (s !== 200) fail("assets", `${asset} returns ${s}`);
  }

  // agent readiness: llms.txt and Markdown content negotiation
  const llmsRes = await fetch(base + "/llms.txt");
  const llms = await llmsRes.text();
  if (llmsRes.status !== 200 || !llmsRes.headers.get("content-type")?.startsWith("text/plain"))
    fail("/llms.txt", `status ${llmsRes.status}, content-type ${llmsRes.headers.get("content-type")}`);
  if (!/^## When to use/m.test(llms)) fail("/llms.txt", "missing its 'When to use' section");
  for (const route of sitemapPaths) {
    const url = trimSlash(SITE + (route === "/" ? "" : route));
    if (!llms.includes(`](${url})`)) fail("/llms.txt", `does not link ${url}`);
  }
  for (const route of sitemapPaths) {
    const res = await fetch(base + route, { headers: { accept: "text/markdown" }, redirect: "manual" });
    const body = await res.text();
    const type = res.headers.get("content-type") ?? "";
    if (res.status !== 200 || !type.startsWith("text/markdown"))
      fail(route, `Accept: text/markdown returned ${res.status} ${type}`);
    else if (!/\bAccept\b/i.test(res.headers.get("vary") ?? "")) fail(route, "Markdown response lacks Vary: Accept");
    else if (!body.includes(`url: ${trimSlash(SITE + (route === "/" ? "" : route))}\n`) || body.length < 200)
      fail(route, "Markdown version is empty or names the wrong URL");
  }
  {
    const res = await fetch(base + "/seo-check-not-found", { headers: { accept: "text/markdown" } });
    const type = res.headers.get("content-type") ?? "";
    if (res.status !== 404 || !type.startsWith("text/markdown") || !(await res.text()).includes("/llms.txt"))
      fail("404", `Accept: text/markdown should get a Markdown 404 linking /llms.txt (got ${res.status} ${type})`);
    const html = await fetch(base + "/seo-check-not-found");
    if (html.status !== 404 || !html.headers.get("content-type")?.startsWith("text/html"))
      fail("404", `HTML 404 page returned ${html.status} ${html.headers.get("content-type")}`);
  }

  // JSON API (api.tavernacle.com in production, /api here): JSON only, always
  // with a Request-Id.
  {
    const api = async (path, init) => {
      const res = await fetch(base + "/api" + path, init);
      const type = res.headers.get("content-type") ?? "";
      let body = null;
      if (type.startsWith("application/json")) body = await res.json();
      return { res, type, body };
    };
    const expect = async (label, path, init, status, check = () => true) => {
      const { res, type, body } = await api(path, init);
      if (res.status !== status || !type.startsWith("application/json") || !res.headers.get("request-id") || !check(body))
        fail("api", `${label}: expected ${status} JSON with a Request-Id, got ${res.status} ${type}`);
    };
    await expect("GET /", "", undefined, 200, (b) => typeof b?.healthz_url === "string" && typeof b?.events_url === "string");
    await expect("GET /healthz", "/healthz", undefined, 200, (b) => b?.status === "ok");
    await expect("GET /events", "/events", undefined, 200, (b) => Array.isArray(b));
    await expect("GET /unknown", "/seo-check-unknown", undefined, 404, (b) => typeof b?.message === "string");
    await expect("POST /healthz", "/healthz", { method: "POST" }, 405, (b) => typeof b?.message === "string");
    await expect("Accept: text/html", "/healthz", { headers: { accept: "text/html" } }, 406, (b) => typeof b?.message === "string");
  }

  // legacy redirects (served by Vercel, so check the config rather than the server)
  const vercel = JSON.parse(readFileSync("vercel.json", "utf8"));
  const redirects = Object.fromEntries(
    (vercel.redirects ?? []).map((r) => [r.source, `${r.destination}${r.permanent ? "" : " (temporary)"}`]),
  );
  for (const [source, destination] of Object.entries(redirects)) {
    const target = destination.split(" ")[0];
    if (target.startsWith("/") && !routes.includes(target)) fail("vercel.json", `redirect ${source} points to missing page ${target}`);
  }

  return {
    robotsTxt: robots.trim().split(/\r?\n/),
    llmsTxt: llms.trim().split(/\r?\n/),
    sitemap: [...sitemapPaths].sort(),
    redirects,
    pages,
  };
}

// ---------------------------------------------------------------- snapshot diff

function diff(before, after, where = "", out = []) {
  if (JSON.stringify(before) === JSON.stringify(after)) return out;
  const isObj = (v) => v && typeof v === "object" && !Array.isArray(v);
  if (isObj(before) && isObj(after)) {
    for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
      diff(before[key], after[key], where ? `${where} › ${key}` : key, out);
    }
  } else {
    const show = (v) => (v === undefined ? "(none)" : JSON.stringify(v));
    out.push(`  ${where}\n      was: ${show(before)}\n      now: ${show(after)}`);
  }
  return out;
}

const current = await withServer(run);

if (warnings.length) {
  console.log(`\nSEO warnings (not blocking):\n${warnings.map((w) => `  - ${w}`).join("\n")}`);
}

if (update) {
  mkdirSync(path.dirname(SNAPSHOT), { recursive: true });
  writeFileSync(SNAPSHOT, JSON.stringify(current, null, 2) + "\n");
  console.log(`\nWrote ${SNAPSHOT}. Commit it with your change.`);
} else if (existsSync(SNAPSHOT)) {
  const changes = diff(JSON.parse(readFileSync(SNAPSHOT, "utf8")), current);
  if (changes.length) {
    errors.push(
      `SEO snapshot changed. If these changes are intended, run \`npm run build && npm run seo:update\` and commit ${SNAPSHOT}:\n${changes.join("\n")}`,
    );
  }
} else {
  errors.push(`${SNAPSHOT} is missing. Run \`npm run build && npm run seo:update\` to create it.`);
}

if (errors.length) {
  console.error(`\nSEO check failed:\n${errors.map((e) => `  - ${e}`).join("\n")}\n`);
  process.exit(1);
}
console.log(`\nSEO check passed (${Object.keys(current.pages).length} pages).`);
