import { errorResponse } from "../../lib/api";

// Unknown API paths get a JSON 404, never the site's HTML 404 page.
const notFound = () => errorResponse(404, "The requested endpoint could not be found.");

export { notFound as GET, notFound as HEAD, notFound as POST, notFound as PUT, notFound as PATCH, notFound as DELETE };
