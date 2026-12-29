import { describe, it, expect } from 'vitest';
import { buildSchedule, dayLabel } from '../../utils/schedule';
import type { CoachingSession, Event, Prospect } from '../../types';

const NOW = new Date(2026, 11, 29, 13, 0);

const appointment = (over: Partial<Prospect>) => ({
  id: 'p1', prospect_name: 'Mei Ling', appointment_status: 'scheduled',
  appointment_date: '2026-12-29', appointment_start_time: '14:00', appointment_end_time: '15:00', ...over,
}) as Prospect;

const session = (start: Date, end: Date) => ({
  id: 's1', title: 'Closing', status: 'scheduled', training_mode: 'online',
  start_date: start.toISOString(), end_date: end.toISOString(),
}) as unknown as CoachingSession;

describe('buildSchedule', () => {
  it("shows an appointment later today, at the time in its own time zone", () => {
    const [item] = buildSchedule({ appointments: [appointment({})] }, NOW);

    expect(item.title).toBe('Mei Ling');
    expect(item.start).toEqual(new Date(2026, 11, 29, 14, 0));
  });

  it('keeps an appointment without a time until the end of its day', () => {
    const items = buildSchedule({ appointments: [appointment({ appointment_start_time: null, appointment_end_time: null })] }, NOW);

    expect(items).toHaveLength(1);
    expect(items[0].hasTime).toBe(false);
  });

  it('keeps a session that has started until it ends', () => {
    const running = session(new Date(2026, 11, 29, 12, 30), new Date(2026, 11, 29, 14, 0));
    const over = session(new Date(2026, 11, 29, 10, 0), new Date(2026, 11, 29, 12, 0));

    expect(buildSchedule({ sessions: [running] }, NOW)).toHaveLength(1);
    expect(buildSchedule({ sessions: [over] }, NOW)).toHaveLength(0);
  });

  it('leaves out closed appointments, cancelled events and anything past the window', () => {
    const cancelled = { id: 'e1', event_title: 'Town hall', status: 'cancelled', start_date: new Date(2026, 11, 30).toISOString() } as Event;

    expect(buildSchedule({
      appointments: [appointment({ appointment_status: 'done' }), appointment({ id: 'p2', appointment_date: '2027-02-01' })],
      events: [cancelled],
    }, NOW)).toEqual([]);
  });

  it('puts appointments, coaching and events in one list, soonest first', () => {
    const items = buildSchedule({
      appointments: [appointment({ appointment_date: '2026-12-31' })],
      sessions: [session(new Date(2026, 11, 30, 9, 0), new Date(2026, 11, 30, 10, 0))],
    }, NOW);

    expect(items.map(i => i.kind)).toEqual(['coaching', 'appointment']);
  });
});

describe('dayLabel', () => {
  it('names today and tomorrow, then gives the date', () => {
    expect(dayLabel(new Date(2026, 11, 29, 23, 0), NOW)).toBe('Today');
    expect(dayLabel(new Date(2026, 11, 30, 1, 0), NOW)).toBe('Tomorrow');
    expect(dayLabel(new Date(2027, 0, 1, 9, 0), NOW)).toMatch(/1 Jan/);
  });

  it("leads from an appointment to that prospect's page", () => {
    const prospect = { id: 'p7', prospect_name: 'Siti', appointment_status: 'scheduled', appointment_date: '2026-03-05', appointment_start_time: '14:00' } as unknown as Prospect;

    expect(buildSchedule({ appointments: [prospect] }, new Date('2026-03-05T09:00:00'))[0].to).toBe('/prospects/p7');
  });
});
