// The site's public, indexable pages. app/sitemap.ts, the Markdown versions
// of pages (next.config.ts, app/md) and /llms.txt are all built from this list,
// so a new page added here shows up in all of them. scripts/check-seo.mjs fails
// if an indexable page under app/ is missing from it.

import type { MetadataRoute } from "next";

type Page = {
  path: "/" | `/${string}`;
  /** Link text in /llms.txt. */
  name: string;
  /** One line for /llms.txt: what an agent finds on this page. */
  summary: string;
  changeFrequency: NonNullable<MetadataRoute.Sitemap[number]["changeFrequency"]>;
  priority: number;
};

export const pages: Page[] = [
  {
    path: "/",
    name: "Home",
    summary: "Overview of the bar, its dueling piano shows, food, drinks and hours.",
    changeFrequency: "weekly",
    priority: 1,
  },
  {
    path: "/schedule",
    name: "Schedule",
    summary: "Upcoming events: dueling pianos, karaoke and special events, with dates and times.",
    changeFrequency: "daily",
    priority: 0.95,
  },
  {
    path: "/shows",
    name: "Shows",
    summary: "What the dueling piano show is like, how song requests work, and the performers.",
    changeFrequency: "weekly",
    priority: 0.9,
  },
  {
    path: "/about",
    name: "About",
    summary: "History of the Tavernacle (since 2002) and what makes it different.",
    changeFrequency: "monthly",
    priority: 0.8,
  },
  {
    path: "/menu",
    name: "Menu",
    summary: "Food and drinks: local Utah beers on tap, cocktails, wine and spirits.",
    changeFrequency: "monthly",
    priority: 0.8,
  },
  {
    path: "/venues",
    name: "Venues",
    summary: "The three private event spaces, their capacity and what they suit.",
    changeFrequency: "monthly",
    priority: 0.7,
  },
  {
    path: "/faq",
    name: "FAQ",
    summary: "Answers about hours, age policy, parking, reservations, dress code and more.",
    changeFrequency: "monthly",
    priority: 0.7,
  },
  {
    path: "/contact",
    name: "Contact & reservations",
    summary: "Table reservations and private event inquiries, address, phone and directions.",
    changeFrequency: "monthly",
    priority: 0.6,
  },
  {
    path: "/privacy",
    name: "Privacy policy",
    summary: "What the website and reservation form collect and how it is used.",
    changeFrequency: "yearly",
    priority: 0.3,
  },
  {
    path: "/terms",
    name: "Terms & conditions",
    summary: "Terms of use, including the optional reservation SMS program.",
    changeFrequency: "yearly",
    priority: 0.3,
  },
];
