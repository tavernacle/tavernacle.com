"use client";

import { useState, useSyncExternalStore } from "react";
import {
  Calendar as CalendarIcon,
  Music,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";

export interface CalendarEvent {
  id: string;
  summary: string;
  description?: string;
  start: {
    dateTime?: string;
    date?: string;
  };
  end: {
    dateTime?: string;
    date?: string;
  };
  location?: string;
}

interface GroupedEvents {
  [dayKey: string]: CalendarEvent[];
}

// Times are the venue's (Mountain Time), the same on the server and in every
// browser, so the schedule renders fully in the HTML, without JavaScript.
const TIME_ZONE = "America/Denver";

const dayKeyFormat = new Intl.DateTimeFormat("en-CA", {
  timeZone: TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
const timeFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: TIME_ZONE,
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});

/** YYYY-MM-DD of an instant, in Mountain Time. */
const dayKey = (time: number | string) => dayKeyFormat.format(new Date(time));

/** Shifts a YYYY-MM-DD day by whole days. */
const addDays = (key: string, days: number) => {
  const date = new Date(`${key}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

/** Formats a YYYY-MM-DD day as a label; the day is already Mountain Time. */
const formatDay = (key: string, options: Intl.DateTimeFormatOptions) =>
  new Date(`${key}T12:00:00Z`).toLocaleDateString("en-US", {
    ...options,
    timeZone: "UTC",
  });

/** The day an event starts on; all-day events carry their date as is. */
const eventDay = (event: CalendarEvent) =>
  event.start.dateTime ? dayKey(event.start.dateTime) : event.start.date;

/** True once an event is over. All-day end dates are exclusive. */
const hasEnded = (event: CalendarEvent, now: number) => {
  if (event.end.dateTime) return new Date(event.end.dateTime).getTime() < now;
  if (event.end.date) return dayKey(now) >= event.end.date;
  return false;
};

const isHappening = (event: CalendarEvent, now: number) =>
  !!event.start.dateTime &&
  !!event.end.dateTime &&
  new Date(event.start.dateTime).getTime() <= now &&
  now <= new Date(event.end.dateTime).getTime();

/** Hour and AM/PM of a start time, e.g. ["9", "PM"]. */
const timeParts = (dateTime: string) => {
  const parts = timeFormat.formatToParts(new Date(dateTime));
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return [part("hour"), part("dayPeriod")];
};

// The browser's clock, ticking each minute so "happening now" stays current.
let clientNow = 0;
const subscribeClock = (onTick: () => void) => {
  const id = setInterval(() => {
    clientNow = Date.now();
    onTick();
  }, 60_000);
  return () => clearInterval(id);
};
const getClientNow = () => clientNow || (clientNow = Date.now());

function groupByDay(events: CalendarEvent[]): GroupedEvents {
  const grouped: GroupedEvents = {};
  for (const event of events) {
    const key = eventDay(event);
    if (!key) continue;
    (grouped[key] ??= []).push(event);
  }
  // Timed events in start order, all-day events last.
  for (const key of Object.keys(grouped)) {
    grouped[key].sort((a, b) => {
      if (!a.start.dateTime !== !b.start.dateTime) return a.start.dateTime ? -1 : 1;
      return (
        new Date(a.start.dateTime || a.start.date || 0).getTime() -
        new Date(b.start.dateTime || b.start.date || 0).getTime()
      );
    });
  }
  return grouped;
}

// Events come from the server with the page, not from a fetch in the browser:
// a page kept open (or restored by Back) across a deploy then still has data
// in the shape its own code expects. The server renders as of renderedAt; the
// browser then switches to its own clock, so past events and "happening now"
// are current without making the HTML depend on JavaScript.
export default function Calendar({
  events,
  renderedAt,
  unavailable = false,
}: {
  events: CalendarEvent[];
  renderedAt: number;
  unavailable?: boolean;
}) {
  const now = useSyncExternalStore(subscribeClock, getClientNow, () => renderedAt);
  const [currentWeek, setCurrentWeek] = useState(0);

  // Scroll to top of calendar section, including the date header
  const scrollToTop = () => {
    const weekHeader = document.querySelector("[data-week-header]");
    const calendarSection = document.querySelector("[data-calendar-section]");
    const scheduleHeader = document.querySelector("h1");
    const targetElement = weekHeader || calendarSection || scheduleHeader;

    if (targetElement) {
      const targetY = window.scrollY + targetElement.getBoundingClientRect().top;
      const headerOffset = 120; // fixed header height
      window.scrollTo({ top: Math.max(0, targetY - headerOffset), behavior: "smooth" });
    } else {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  const changeWeek = (newWeek: number) => {
    setCurrentWeek(newWeek);
    // Small delay to ensure state update, then scroll
    setTimeout(scrollToTop, 100);
  };

  // Week 0 is today plus the next 6 days; later weeks are the following days
  // that have events, 7 at a time.
  const todayKey = dayKey(now);
  const nextWeekKey = addDays(todayKey, 7);
  const grouped = groupByDay(events.filter((event) => !hasEnded(event, now)));
  const days = Object.keys(grouped).sort();
  const futureDays = days.filter((key) => key >= nextWeekKey);
  const totalUpcomingWeeks = 1 + Math.ceil(futureDays.length / 7);

  const weekDays =
    currentWeek === 0
      ? days.filter((key) => key >= todayKey && key < nextWeekKey)
      : futureDays.slice((currentWeek - 1) * 7, currentWeek * 7);
  const isCurrentWeek = currentWeek === 0;
  const hasNextWeek = currentWeek < totalUpcomingWeeks - 1;
  const hasPrevWeek = currentWeek > 0;

  if (unavailable) {
    return (
      <div className="text-center py-20">
        <CalendarIcon className="w-12 h-12 text-foreground/30 mx-auto mb-4" />
        <p className="text-foreground/60">
          Unable to load events at this time.
        </p>
      </div>
    );
  }

  if (events.length === 0) {
    return (
      <div className="text-center py-20">
        <Music className="w-12 h-12 text-[#f7931e] mx-auto mb-4" />
        <p className="text-foreground/60">No upcoming events scheduled.</p>
      </div>
    );
  }

  if (weekDays.length === 0) {
    return (
      <div className="text-center py-20">
        <Music className="w-12 h-12 text-[#f7931e] mx-auto mb-4" />
        <p className="text-foreground/60">
          {currentWeek === 0
            ? "No upcoming events this week."
            : "No events this week."}
        </p>
      </div>
    );
  }


  return (
    <div className="space-y-8" data-calendar-section>
      {/* Week Title with This Week button */}
      <div
        className="flex items-start justify-between border-b border-white/10 pb-4"
        data-week-header
      >
        <div>
          <h2 className="text-xl font-bold text-[#f7931e] mb-1">
            {isCurrentWeek
              ? "Today & Upcoming"
              : `${formatDay(weekDays[0], { month: "short", day: "numeric" })} - ${formatDay(weekDays[weekDays.length - 1], { month: "short", day: "numeric" })}`}
          </h2>
          <p className="text-foreground/50 text-sm">
            {weekDays.reduce((count, key) => count + grouped[key].length, 0)}{" "}
            events · Mountain Time
          </p>
        </div>
        {currentWeek !== 0 && (
          <button
            onClick={() => changeWeek(0)}
            className="flex items-center gap-2 px-4 py-2 rounded-lg bg-[#f7931e]/10 text-[#f7931e] hover:bg-[#f7931e]/20 border border-[#f7931e]/20 transition-colors font-medium text-sm"
          >
            <CalendarIcon className="w-4 h-4" />
            <span>Return to Today</span>
          </button>
        )}
      </div>

      {/* Events Grouped by Date */}
      <div className="space-y-8">
        {weekDays.map((dateKey) => (
          <div key={dateKey} className="space-y-3">
            {/* Date Header - Simple */}
            <div className="flex items-baseline gap-3 border-b border-white/5 pb-2">
              <h3 className="text-lg font-bold text-foreground">
                {formatDay(dateKey, {
                  weekday: "long",
                  month: "long",
                  day: "numeric",
                  year: "numeric",
                })}
              </h3>
              <div className="h-px flex-1 bg-linear-to-r from-white/10 to-transparent"></div>
            </div>

            {/* Events for this date */}
            <div className="space-y-3">
              {grouped[dateKey].map((event) => {
                const startDateTime = event.start.dateTime;
                const isHappeningNow = isHappening(event, now);
                const [hour, dayPeriod] = startDateTime
                  ? timeParts(startDateTime)
                  : [];

                return (
                  <div
                    key={event.id}
                    className="group relative bg-linear-to-br from-white/5 to-white/2 backdrop-blur-sm rounded-xl border border-white/10"
                  >
                    {/* Subtle accent line */}
                    <div
                      className={`absolute left-0 top-0 bottom-0 w-1 bg-linear-to-b ${
                        isHappeningNow
                          ? "from-green-500 to-green-600 animate-pulse"
                          : "from-[#f7931e] to-[#ff6b35]"
                      } opacity-60`}
                    ></div>

                    <div className="flex gap-4 p-4 pl-6">
                      {/* Time Badge */}
                      {startDateTime && (
                        <div className="shrink-0">
                          <div
                            className={`flex flex-col items-center justify-center w-16 h-16 rounded-lg border ${
                              isHappeningNow
                                ? "bg-green-500/10 border-green-500/20"
                                : "bg-[#f7931e]/10 border-[#f7931e]/20"
                            }`}
                          >
                            <span
                              className={`text-xl font-bold leading-none ${
                                isHappeningNow
                                  ? "text-green-500"
                                  : "text-[#f7931e]"
                              }`}
                            >
                              {hour}
                            </span>
                            <span
                              className={`text-xs mt-0.5 ${
                                isHappeningNow
                                  ? "text-green-500/70"
                                  : "text-[#f7931e]/70"
                              }`}
                            >
                              {dayPeriod}
                            </span>
                          </div>
                        </div>
                      )}

                      {/* Event Details */}
                      <div className="flex-1 min-w-0 flex flex-col justify-center">
                        <h4 className="text-lg font-bold text-white leading-tight">
                          {event.summary}
                        </h4>

                        {event.description && (
                          <p className="text-white/50 text-sm line-clamp-1 mt-0.5">
                            {event.description}
                          </p>
                        )}

                        {/* "Happening Now!" Badge - Compact positioning */}
                        {isHappeningNow && (
                          <div className="mt-1">
                            <div className="inline-block py-0 px-3 rounded-full bg-green-500/20 border border-green-500/30 backdrop-blur-sm">
                              <span className="text-green-400 text-[10px] font-bold uppercase tracking-wide leading-none">
                                Happening Now!
                              </span>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      {/* Week Navigation - Bottom - Simplified */}
      {totalUpcomingWeeks > 1 && (
        <div className="flex items-center justify-between pt-6 border-t border-white/10">
          <button
            onClick={() => changeWeek(Math.max(0, currentWeek - 1))}
            disabled={!hasPrevWeek}
            className={`flex items-center gap-2 px-5 py-2.5 rounded-lg font-medium transition-all ${
              hasPrevWeek
                ? "bg-white/10 text-foreground hover:bg-white/15 border border-white/10"
                : "bg-white/5 text-white/20 cursor-not-allowed border border-white/5"
            }`}
          >
            <ChevronLeft className="w-4 h-4" />
            <span>Previous</span>
          </button>

          <button
            onClick={() =>
              changeWeek(Math.min(totalUpcomingWeeks - 1, currentWeek + 1))
            }
            disabled={!hasNextWeek}
            className={`flex items-center gap-2 px-5 py-2.5 rounded-lg font-medium transition-all ${
              hasNextWeek
                ? "bg-white/10 text-foreground hover:bg-white/15 border border-white/10"
                : "bg-white/5 text-white/20 cursor-not-allowed border border-white/5"
            }`}
          >
            <span>Next</span>
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
}
