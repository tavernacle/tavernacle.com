import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { methodNotAllowed } from "../../../lib/api";

// Called by Vercel Cron (vercel.json) to refresh the events cache ahead of its
// 6-hour revalidation. Vercel sends Authorization: Bearer $CRON_SECRET. Fails
// closed: with no CRON_SECRET configured, nobody can trigger it, and events
// still refresh on the route's own revalidate interval.
export async function GET(request: NextRequest) {
  const authHeader = request.headers.get('authorization');
  const cronSecret = process.env.CRON_SECRET;

  if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ message: 'Missing or invalid Authorization header.' }, { status: 401 });
  }

  try {
    // Revalidate everything that shows events
    revalidatePath('/api/events');
    revalidatePath('/schedule');
    
    // Also trigger a fetch to warm the cache
    const baseUrl = request.nextUrl.origin;
    await fetch(`${baseUrl}/api/events`, {
      cache: 'no-store',
    });

    console.log('Events cache revalidated successfully');
    
    return NextResponse.json({ 
      revalidated: true, 
      timestamp: new Date().toISOString() 
    });
  } catch (error) {
    console.error('Error revalidating events cache:', error);
    return NextResponse.json(
      { message: error instanceof Error ? error.message : 'Unknown error' },
      { status: 500 }
    );
  }
}

export const { POST, PUT, PATCH, DELETE } = methodNotAllowed("GET, HEAD");
