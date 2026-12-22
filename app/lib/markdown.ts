// Markdown versions of pages, for agents that send `Accept: text/markdown`
// (rewritten to app/md in next.config.ts). Pages are written in TSX, so the
// Markdown is made from the page's own rendered HTML (its <main>) rather than a
// second copy of the content that could drift from it.

import TurndownService from "turndown";
import { pages } from "./pages";
import { siteConfig } from "./seo";

const turndown = new TurndownService({
  headingStyle: "atx",
  bulletListMarker: "-",
  codeBlockStyle: "fenced",
});
// Visual-only and interactive markup carries nothing an agent can use. The
// site's images are photos and decoration; the text around them says it all.
turndown.remove(["script", "style", "noscript", "iframe", "button", "form", "template"]);
turndown.addRule("images", { filter: "img", replacement: () => "" });
turndown.remove((node) => node.nodeName.toLowerCase() === "svg");
// Line breaks inside a heading are styling; keep the heading on one line.
turndown.addRule("headingBreaks", {
  filter: (node) => node.nodeName === "BR" && /^H[1-6]$/.test(node.parentNode?.nodeName ?? ""),
  replacement: () => " ",
});
// Card-style links wrap whole blocks; flatten their text onto one line, give
// phone links a plain number, and keep adjacent links apart.
turndown.addRule("links", {
  filter: (node) => node.nodeName === "A" && !!(node as HTMLElement).getAttribute("href"),
  replacement: (content, node) => {
    const text = content.replace(/\s+/g, " ").trim();
    let href = (node as HTMLElement).getAttribute("href")!;
    if (href.startsWith("tel:")) href = `tel:${href.slice(4).replace(/[^\d+]/g, "")}`;
    return text ? ` [${text}](${href}) ` : "";
  },
});

const decode = (s: string) =>
  s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");

/** "18:00" -> "6pm", "01:30" -> "1:30am" */
const clock = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return `${h % 12 || 12}${m ? `:${String(m).padStart(2, "0")}` : ""}${h < 12 ? "am" : "pm"}`;
};
const hours = `${clock(siteConfig.hours.opens)}–${clock(siteConfig.hours.closes)}`;

const absolute = (path: string) => `${siteConfig.url}${path === "/" ? "" : path}`;

const contactBlock = () =>
  [
    "## Visit",
    "",
    `- **Address:** ${siteConfig.address.street}, ${siteConfig.address.city}, ${siteConfig.address.state} ${siteConfig.address.zip}`,
    `- **Phone:** ${siteConfig.phone}`,
    `- **Email:** ${siteConfig.email}`,
    `- **Hours:** nightly, ${hours}`,
    `- **Reservations and private events:** ${absolute("/contact")}`,
  ].join("\n");

type CalendarEvent = {
  summary?: string;
  start?: { dateTime?: string; date?: string };
  end?: { dateTime?: string; date?: string };
};

/** The live event list, since the schedule page renders it in the browser. */
async function upcomingEvents(origin: string): Promise<string> {
  try {
    const res = await fetch(`${origin}/api/events`, { headers: { accept: "application/json" } });
    if (!res.ok) return "";
    const data = (await res.json()) as CalendarEvent[];
    const items = Array.isArray(data) ? data : [];
    const when = new Intl.DateTimeFormat("en-US", {
      timeZone: "America/Denver",
      weekday: "short",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
    const day = new Intl.DateTimeFormat("en-US", {
      timeZone: "UTC",
      weekday: "short",
      month: "short",
      day: "numeric",
    });
    const lines = items
      .filter((e) => e.summary && (e.start?.dateTime || e.start?.date))
      .map((e) => {
        const start = e.start?.dateTime
          ? when.format(new Date(e.start.dateTime))
          : day.format(new Date(e.start!.date!));
        return `- ${start}: ${e.summary!.replace(/\s+/g, " ").trim()}`;
      });
    if (!lines.length) return "";
    return [
      "## Upcoming events (Mountain Time)",
      "",
      ...lines,
      "",
      `Machine-readable: https://api.tavernacle.com/events (JSON array, Google Calendar event format).`,
    ].join("\n");
  } catch {
    return "";
  }
}

const notFound = (path: string) =>
  [
    "# Page not found",
    "",
    `There is no page at \`${path}\` on ${siteConfig.name}'s website.`,
    "",
    `- Pages and what each covers: ${absolute("/llms.txt")}`,
    `- Sitemap: ${absolute("/sitemap.xml")}`,
    `- Home: ${siteConfig.url}`,
    "",
  ].join("\n");

export async function renderMarkdownPage(
  origin: string,
  path: string,
): Promise<{ status: number; body: string }> {
  const page = pages.find((p) => p.path === path);
  if (!page) return { status: 404, body: notFound(path) };

  // Previews sit behind Vercel Deployment Protection; Vercel provides this
  // secret to its own deployments when the bypass is configured as an env var.
  const bypass = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
  const res = await fetch(`${origin}${path}`, {
    headers: { accept: "text/html", ...(bypass && { "x-vercel-protection-bypass": bypass }) },
    redirect: "manual",
  });
  if (res.status !== 200) throw new Error(`Rendering ${path} returned ${res.status}`);
  const html = await res.text();

  const title = decode(html.match(/<title>([\s\S]*?)<\/title>/)?.[1] ?? page.name);
  const description = decode(html.match(/<meta name="description" content="([^"]*)"/)?.[1] ?? page.summary);
  const main = html.match(/<main\b[^>]*>([\s\S]*)<\/main>/)?.[1] ?? "";
  const content = turndown
    .turndown(main)
    // Links and images to absolute URLs, so the Markdown works out of context.
    .replace(/\]\(\/(?!\/)/g, `](${siteConfig.url}/`)
    // Tidy the spacing the link rule leaves around links.
    .replace(/^ +\[/gm, "[")
    .replace(/\) +\[/g, ") [")
    .replace(/\) +$/gm, ")")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  const events = path === "/schedule" ? await upcomingEvents(origin) : "";

  const yaml = (s: string) => JSON.stringify(s);
  const body = [
    ["---", `title: ${yaml(title)}`, `description: ${yaml(description)}`, `url: ${absolute(path)}`, "---"].join("\n"),
    content,
    events,
    contactBlock(),
  ]
    .filter(Boolean)
    .join("\n\n")
    .replace(/\n{3,}/g, "\n\n");

  return { status: 200, body: `${body}\n` };
}

export function renderLlmsTxt(): string {
  return [
    `# ${siteConfig.name}`,
    "",
    `> ${siteConfig.description}`,
    "",
    `${siteConfig.name} ("the Tavernacle") is a bar and live music venue at ${siteConfig.address.street} in downtown ${siteConfig.address.city}, ${siteConfig.address.state}, open nightly ${hours}. It is known for dueling piano shows where the audience requests songs, plus karaoke nights, a full bar and kitchen, and three private event spaces.`,
    "",
    "## When to use this site",
    "",
    "Use it when someone asks about:",
    "",
    "- What's on at the Tavernacle tonight or on a given date (shows, karaoke, special events).",
    "- Opening hours, location, parking, age policy, dress code or accessibility.",
    "- Booking a table, or holding a party, corporate event or celebration in a private space in downtown Salt Lake City.",
    "- Where to find dueling pianos, a piano bar or live music in Salt Lake City.",
    "",
    "Reservations and event inquiries are made by a person through the contact page form or by phone; there is no booking API.",
    "",
    "## How to read it",
    "",
    "- Every page below returns Markdown when requested with `Accept: text/markdown`, and HTML otherwise.",
    "- JSON API: https://api.tavernacle.com lists its endpoints. Upcoming events: https://api.tavernacle.com/events (a JSON array, the next two weeks, Google Calendar event format; times are Mountain Time).",
    `- Sitemap: ${absolute("/sitemap.xml")}`,
    "",
    "## Pages",
    "",
    ...pages.map((p) => `- [${p.name}](${absolute(p.path)}): ${p.summary}`),
    "",
    "## Contact",
    "",
    `- Phone: ${siteConfig.phone}`,
    `- Email: ${siteConfig.email}`,
    `- Address: ${siteConfig.address.street}, ${siteConfig.address.city}, ${siteConfig.address.state} ${siteConfig.address.zip}`,
    "",
  ].join("\n");
}
