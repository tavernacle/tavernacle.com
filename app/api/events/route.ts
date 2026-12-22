import { NextResponse } from "next/server";
import { methodNotAllowed } from "../../lib/api";
import { getUpcomingEvents } from "../../lib/events";

// Cache for 6 hours; the cron in vercel.json warms it via ./revalidate.
export const revalidate = 21600;
export const dynamic = "force-static";

export async function GET() {
  try {
    const events = await getUpcomingEvents();
    return NextResponse.json(events, {
      headers: {
        "Cache-Control":
          process.env.DISABLE_CACHE === "true"
            ? "no-store, no-cache, must-revalidate"
            : "public, s-maxage=21600, stale-while-revalidate=10800",
      },
    });
  } catch (error) {
    console.error("Error fetching calendar events:", error);
    return NextResponse.json(
      { message: "Could not load events from the calendar. Try again shortly." },
      { status: 500 },
    );
  }
}

export const { POST, PUT, PATCH, DELETE } = methodNotAllowed("GET, HEAD");
