import { NextResponse, type NextRequest } from "next/server";
import { v7 as uuidv7 } from "uuid";
import { API_HOST, errorResponse } from "./app/lib/api";

const SITE = "https://www.tavernacle.com";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Access-Control-Expose-Headers": "Request-Id",
  "Access-Control-Max-Age": "86400",
};

/** The API only speaks JSON: anything else in Accept gets a 406. */
function acceptsJson(accept: string | null): boolean {
  if (!accept) return true;
  return accept
    .split(",")
    .map((part) => part.split(";")[0].trim().toLowerCase())
    .some((type) => type === "*/*" || type === "application/*" || type === "application/json" || type.endsWith("+json"));
}

export function proxy(request: NextRequest): Response {
  const host = (request.headers.get("host") ?? "").split(":")[0].toLowerCase();
  const { pathname, search } = request.nextUrl;
  const isApiHost = host === API_HOST || host === "api.localhost";

  // Any other subdomain (DNS sends every *.tavernacle.com to Vercel) goes to
  // the site. Temporary, so a real subdomain can be added later.
  if (!isApiHost && host.endsWith(".tavernacle.com") && host !== "www.tavernacle.com") {
    return NextResponse.redirect(`${SITE}${pathname}${search}`, 307);
  }

  if (isApiHost && pathname === "/robots.txt") {
    return new Response("User-agent: *\nDisallow: /\n", {
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=86400" },
    });
  }

  // UUID v7 request IDs are time-ordered, so they sort by when they happened.
  const headers: Record<string, string> = { "Request-Id": uuidv7(), ...corsHeaders };

  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });

  if (!acceptsJson(request.headers.get("accept"))) {
    return errorResponse(406, "This API only responds with JSON. Send Accept: application/json.", {
      headers: { ...headers, Vary: "Accept" },
    });
  }

  // api.tavernacle.com/<path> -> /api/<path>; /api/* on the site passes through.
  let response: NextResponse;
  if (isApiHost) {
    const url = request.nextUrl.clone();
    url.pathname = pathname === "/" ? "/api" : `/api${pathname}`;
    response = NextResponse.rewrite(url);
  } else {
    response = NextResponse.next();
  }
  for (const [key, value] of Object.entries(headers)) response.headers.set(key, value);
  return response;
}

export const config = {
  matcher: [
    "/api",
    "/api/:path*",
    // Every path on the API host and on other subdomains; the www site and the
    // apex don't run the proxy for their pages.
    { source: "/:path*", has: [{ type: "host", value: "api\\.tavernacle\\.com" }] },
    { source: "/:path*", has: [{ type: "host", value: "api\\.localhost" }] },
    { source: "/:path*", has: [{ type: "host", value: "(?!www\\.).+\\.tavernacle\\.com" }] },
  ],
};
