import { methodNotAllowed } from "../../lib/api";

// Liveness check for monitors and load balancers: 200 while the app serves.
export const dynamic = "force-dynamic";

export function GET() {
  return Response.json({ status: "ok" }, { headers: { "Cache-Control": "no-store" } });
}

export const { POST, PUT, PATCH, DELETE } = methodNotAllowed("GET, HEAD");
