// Accessibility check against a running site: axe (WCAG 2.0-2.2 A and AA) on
// every page in the sitemap plus the 404 page, at desktop width and at 320px.
// Exits 1 on any violation. The site has one (dark) color scheme, so there is
// no light pass.
//
//   npm run a11y -- https://tavernacle-git-branch-tavernacle.vercel.app
//   npm run a11y -- http://localhost:3000 --shard 2/4   (the second quarter of the pages)
//
// VERCEL_AUTOMATION_BYPASS_SECRET lets it through Vercel Deployment Protection
// on preview deployments. CHROME_PATH runs it with an installed Chrome instead
// of Playwright's own Chromium.
import { chromium } from "playwright";
import { AxeBuilder } from "@axe-core/playwright";

const args = process.argv.slice(2);
const shardArg = args.indexOf("--shard");
const [shard, shards] = shardArg >= 0 ? args.splice(shardArg, 2)[1].split("/").map(Number) : [1, 1];
const base = (args[0] ?? "https://www.tavernacle.com").replace(/\/$/, "");
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const WIDTHS = [1280, 320];

const bypass = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
// Sent only to the deployment itself, never to third parties the page loads.
const bypassHeaders = bypass ? { "x-vercel-protection-bypass": bypass } : {};
const origin = new URL(base).origin;

const NOT_FOUND_PROBE = "/a11y-check-not-found";

/** Every page in the sitemap, on this deployment, plus a page that 404s. */
async function pages() {
  // No redirects: Deployment Protection answers with a redirect to Vercel's
  // login page, which must fail the run rather than be checked as our site.
  const res = await fetch(`${base}/sitemap.xml`, { headers: bypassHeaders, redirect: "manual" });
  if (res.status !== 200) {
    const hint = res.status >= 300 && res.status < 400 && !bypass ? " (protected deployment: set VERCEL_AUTOMATION_BYPASS_SECRET)" : "";
    throw new Error(`${base}/sitemap.xml returned ${res.status}${hint}`);
  }
  const xml = await res.text();
  const paths = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]).pathname);
  if (!paths.length) throw new Error(`${base}/sitemap.xml lists no pages`);
  return [...new Set([...paths, NOT_FOUND_PROBE])];
}

const all = await pages().catch((e) => {
  console.error(String(e.message ?? e));
  process.exit(1);
});
const list = all.filter((_, i) => i % shards === shard - 1);
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
// Named in the user agent so the crawl reads as ours in Vercel's logs and
// analytics, not as an unknown headless bot.
const userAgent = `${await browser.newPage().then(async (p) => {
  const ua = await p.evaluate(() => navigator.userAgent);
  await p.close();
  return ua;
})} tavernacle-a11y`;

const failures = [];
for (const width of WIDTHS) {
  const context = await browser.newContext({
    viewport: { width, height: 900 },
    colorScheme: "dark",
    userAgent,
  });
  // Skip analytics and Next.js link prefetches; axe needs none of them.
  await context.route(/google-analytics\.com|googletagmanager\.com|vercel-insights|\/_vercel\/(insights|speed-insights)/, (r) =>
    r.abort(),
  );
  await context.route("**/*", (r) => {
    const request = r.request();
    if (request.headers()["next-router-prefetch"]) return r.abort();
    if (bypass && new URL(request.url()).origin === origin)
      return r.continue({ headers: { ...request.headers(), ...bypassHeaders } });
    return r.continue();
  });
  let i = 0;
  const worker = async () => {
    while (i < list.length) {
      const path = list[i++];
      const page = await context.newPage();
      try {
        const res = await page.goto(`${base}${path}`, { waitUntil: "load", timeout: 60000 });
        const expected = path === NOT_FOUND_PROBE ? 404 : 200;
        if (res?.status() !== expected || new URL(page.url()).origin !== new URL(base).origin) {
          failures.push(`${width}px ${path}: expected ${expected}, got ${res?.status()} at ${page.url()}`);
          continue;
        }
        // Fades and entrance animations would have axe read contrast mid-transition.
        await page.addStyleTag({
          content: "*,*::before,*::after{transition:none!important;animation:none!important}",
        });
        await page.waitForTimeout(500);
        // Check our <iframe> elements (titles etc.) but not the third-party
        // content inside them (Google Forms, Maps), which we can't change.
        const { violations } = await new AxeBuilder({ page })
          .withTags(TAGS)
          .options({ iframes: false })
          .analyze();
        for (const v of violations)
          failures.push(
            `${width}px ${path}: ${v.id} (${v.impact}) ${v.help}\n` +
              v.nodes
                .slice(0, 3)
                .map(
                  (n) => `    ${n.target.join(" ")}\n      ${n.failureSummary?.split("\n").slice(1).join(" ")}`,
                )
                .join("\n"),
          );
      } catch (e) {
        failures.push(`${width}px ${path}: could not check (${String(e).split("\n")[0]})`);
      } finally {
        await page.close();
      }
    }
  };
  await Promise.all(Array.from({ length: 4 }, worker));
  await context.close();
}
await browser.close();

console.log(
  `Checked ${list.length} pages${shards > 1 ? ` (shard ${shard}/${shards})` : ""} at ${WIDTHS.join("px, ")}px on ${base}`,
);
if (failures.length) {
  console.log(`\n${failures.length} violation(s):\n\n${failures.join("\n\n")}`);
  process.exit(1);
}
console.log("No violations.");
