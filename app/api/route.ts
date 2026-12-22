import { apiBaseUrl, methodNotAllowed } from "../lib/api";

// The API root lists its endpoints, the way https://api.github.com does.
export function GET(request: Request) {
  const base = apiBaseUrl(request);
  return Response.json(
    {
      healthz_url: `${base}/healthz`,
      events_url: `${base}/events`,
      documentation_url: "https://www.tavernacle.com/llms.txt",
    },
    { headers: { "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400" } },
  );
}

export const { POST, PUT, PATCH, DELETE } = methodNotAllowed("GET, HEAD");
