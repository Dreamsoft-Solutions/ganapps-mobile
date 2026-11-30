import { formatRelativeDay } from '@/utils/formatting';

/** The dates a dated list groups by: a start, and an end when the organizer set one. */
export interface DatedEvent {
  startDate: string;
  endDate?: string | null;
}

/** One titled run of events, the shape `SectionList` takes. */
export interface EventSection<T extends DatedEvent> {
  title: string;
  data: T[];
}

/** Milliseconds in one day. */
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Whether an event has started and not yet ended. An event with no end date counts as over once it starts.
 *
 * @param event - The event's dates.
 * @param now - The moment to compare against.
 * @returns True while the event is running.
 */
export function isHappeningNow(event: DatedEvent, now: Date = new Date()): boolean {
  if (!event.endDate) return false;
  return new Date(event.startDate) <= now && new Date(event.endDate) > now;
}

/**
 * Calendar days from today to a date, negative in the past.
 */
function daysFromToday(date: string, now: Date): number {
  const target = new Date(date);
  const targetDay = new Date(target.getFullYear(), target.getMonth(), target.getDate());
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((targetDay.getTime() - today.getTime()) / DAY_MS);
}

/**
 * Appends an event to the section with this title, opening a new section when the title changes. Input
 * arrives sorted, so a title never comes back after another one.
 */
function pushInto<T extends DatedEvent>(sections: EventSection<T>[], title: string, event: T): void {
  const last: EventSection<T> | undefined = sections.at(-1);
  if (last?.title === title) last.data.push(event);
  else sections.push({ title, data: [event] });
}

/**
 * Groups upcoming events, sorted by start ascending, into Today, This week and Later.
 *
 * @param events - Upcoming events in start order, as the joined list returns them.
 * @param now - The moment to compare against.
 * @returns The non-empty sections in order.
 * @example
 * <SectionList sections={groupUpcomingEvents(items)} ... />
 */
export function groupUpcomingEvents<T extends DatedEvent>(
  events: readonly T[],
  now: Date = new Date(),
): EventSection<T>[] {
  const sections: EventSection<T>[] = [];
  for (const event of events) {
    const days: number = daysFromToday(event.startDate, now);
    pushInto(sections, days <= 0 ? 'Today' : days < 7 ? 'This week' : 'Later', event);
  }
  return sections;
}

/**
 * Groups started events, sorted by start descending, into Happening now and then one section per month
 * (`November`, or `November 2025` outside the current year).
 *
 * @param events - Started events, newest first, as the joined list returns them.
 * @param now - The moment to compare against.
 * @returns The non-empty sections in order.
 */
export function groupPastEvents<T extends DatedEvent>(events: readonly T[], now: Date = new Date()): EventSection<T>[] {
  const sections: EventSection<T>[] = [];
  for (const event of events) {
    const start = new Date(event.startDate);
    const title: string = isHappeningNow(event, now)
      ? 'Happening now'
      : start.toLocaleDateString(
          'en-US',
          start.getFullYear() === now.getFullYear() ? { month: 'long' } : { month: 'long', year: 'numeric' },
        );
    pushInto(sections, title, event);
  }
  return sections;
}

/**
 * The note after an event's status: how far off or how long ago it is, or that it is running. Today and
 * tomorrow return `null`, since the card's time line already says so.
 *
 * @param event - The event's dates.
 * @param now - The moment to compare against.
 * @returns `Happening now`, `In 3 days`, `2 weeks ago`, or `null`.
 * @example
 * formatEventDistance({ startDate: '2026-12-04T10:00:00Z' }, new Date('2026-11-30T09:00:00Z')); // 'In 4 days'
 */
export function formatEventDistance(event: DatedEvent, now: Date = new Date()): string | null {
  if (isHappeningNow(event, now)) return 'Happening now';
  const days: number = daysFromToday(event.startDate, now);
  if (days === 0 || days === 1) return null;
  return formatRelativeDay(event.startDate, now);
}
