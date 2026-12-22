import { renderMarkdownPage } from "../../lib/markdown";
import { siteConfig } from "../../lib/seo";

// Target of the `Accept: text/markdown` rewrites in next.config.ts. The path
// segments are the original page path, so /about arrives here as /md/about.
export async function GET(request: Request, { params }: { params: Promise<{ path?: string[] }> }) {
  const { path = [] } = await params;
  const page = `/${path.join("/")}`;
  const { status, body } = await renderMarkdownPage(new URL(request.url).origin, page);
  return new Response(body, {
    status,
    headers: {
      "Content-Type": "text/markdown; charset=utf-8",
      Vary: "Accept",
      // The HTML page is the canonical version for search engines.
      ...(status === 200 && { Link: `<${siteConfig.url}${page === "/" ? "" : page}>; rel="canonical"` }),
      "Cache-Control":
        status === 200 ? "public, s-maxage=3600, stale-while-revalidate=86400" : "public, s-maxage=300",
    },
  });
}
