// Shared pieces of the JSON API. In production it is served at
// https://api.tavernacle.com/<path>; the same routes answer at /api/<path> on
// the main site and locally. proxy.ts maps the API host onto app/api and adds
// Request-Id and CORS headers to every API response.
//
// Conventions (https://www.syntaqx.com/docs/api-design/principles): bare JSON
// bodies (an object for a resource, an array for a list, no envelope), status
// codes that carry the outcome, errors as { message, errors? }, metadata in
// headers, and no version in the URL.

export const API_HOST = "api.tavernacle.com";

/** Error body, per https://www.syntaqx.com/docs/requests/error-responses */
export type ApiError = { message: string; errors?: Record<string, string[]> };

export function errorResponse(
  status: number,
  message: string,
  options?: { errors?: ApiError["errors"]; headers?: HeadersInit },
): Response {
  const body: ApiError = { message, ...(options?.errors && { errors: options.errors }) };
  return Response.json(body, { status, headers: options?.headers });
}

/**
 * Handlers for the methods a route doesn't support, so they get a JSON 405
 * with an Allow header instead of Next's empty one:
 * `export const { POST, PUT, PATCH, DELETE } = methodNotAllowed("GET, HEAD");`
 */
export function methodNotAllowed(allow: string) {
  const handler = () =>
    errorResponse(405, `This endpoint only supports ${allow}.`, { headers: { Allow: `${allow}, OPTIONS` } });
  return { POST: handler, PUT: handler, PATCH: handler, DELETE: handler };
}

/**
 * The API's base URL as the caller reached it: https://api.tavernacle.com in
 * production, or <origin>/api on the main site, previews and locally.
 */
export function apiBaseUrl(request: Request): string {
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? "localhost";
  const proto =
    request.headers.get("x-forwarded-proto") ?? (host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https");
  return host.split(":")[0] === API_HOST || host.startsWith("api.localhost")
    ? `${proto}://${host}`
    : `${proto}://${host}/api`;
}
