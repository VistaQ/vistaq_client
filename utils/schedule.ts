import { CoachingSession, Event, Prospect, TRAINING_MODE_LABELS } from '../types';

export interface ScheduleItem {
  id: string;
  kind: 'appointment' | 'coaching' | 'event';
  title: string;
  start: Date;
  /** When the item stops being upcoming. */
  end: Date;
  /** Appointments without a time show no clock. */
  hasTime: boolean;
  place?: string;
  /** The page that owns the item. */
  to: string;
  /** Online event to join straight from the schedule. Coaching is joined from its own page, which records attendance. */
  joinUrl?: string;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const OPEN_APPOINTMENTS = new Set(['scheduled', 'rescheduled', 'not_done']);

/** Appointment dates have no time zone, so read them as local days. */
function localDate(day: string, time: string | null | undefined, fallback: string): Date {
  return new Date(`${day.slice(0, 10)}T${(time || fallback).slice(0, 5)}:00`);
}

/** What is on now or starts within `days`, soonest first. An item stays until it ends. */
export function buildSchedule(
  { appointments = [], sessions = [], events = [] }: { appointments?: Prospect[]; sessions?: CoachingSession[]; events?: Event[] },
  now: Date,
  days = 7,
): ScheduleItem[] {
  const until = now.getTime() + days * DAY_MS;

  const items: ScheduleItem[] = [
    ...appointments
      .filter(p => p.appointment_date && OPEN_APPOINTMENTS.has(p.appointment_status ?? ''))
      .map(p => ({
        id: `appointment-${p.id}`,
        kind: 'appointment' as const,
        title: p.prospect_name ?? 'Appointment',
        start: localDate(p.appointment_date!, p.appointment_start_time, '00:00'),
        end: localDate(p.appointment_date!, p.appointment_end_time ?? p.appointment_start_time, '23:59'),
        hasTime: Boolean(p.appointment_start_time),
        place: p.appointment_location || undefined,
        to: `/prospects/${p.id}`,
      })),
    ...sessions
      .filter(s => s.status !== 'cancelled')
      .map(s => ({
        id: `coaching-${s.id}`,
        kind: 'coaching' as const,
        title: s.title,
        start: new Date(s.start_date),
        end: new Date(s.end_date ?? s.start_date),
        hasTime: true,
        place: TRAINING_MODE_LABELS[s.training_mode],
        to: '/coaching',
      })),
    ...events
      .filter(e => e.status !== 'cancelled')
      .map(e => ({
        id: `event-${e.id}`,
        kind: 'event' as const,
        title: e.event_title,
        start: new Date(e.start_date),
        end: new Date(e.end_date ?? e.start_date),
        hasTime: true,
        place: e.venue || (e.meeting_link ? 'Online' : undefined),
        to: '/events',
        joinUrl: e.meeting_link || undefined,
      })),
  ];

  return items
    .filter(i => !Number.isNaN(i.start.getTime()) && i.end >= now && i.start.getTime() <= until)
    .sort((a, b) => a.start.getTime() - b.start.getTime());
}

/** "Today", "Tomorrow", then "Fri 2 Jan". */
export function dayLabel(date: Date, now: Date): string {
  const midnight = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diff = Math.round((midnight(date) - midnight(now)) / DAY_MS);
  if (diff <= 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  return date.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
}
