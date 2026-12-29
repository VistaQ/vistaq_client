import { describe, it, expect } from 'vitest';
import type { Prospect } from '../../types';
import { appointmentUpdate, contactUpdate, outcomeUpdate, prospectStep } from '../../utils/prospectFlow';

const make = (overrides: Partial<Record<keyof Prospect, unknown>> = {}) => ({
  id: 'p1', agent_id: 'a1', prospect_name: 'Test Person', prospect_phone: '+60123456789', prospect_email: null, current_stage: 'prospect', ...overrides,
}) as unknown as Prospect;

const booked = { current_stage: 'appointment', appointment_status: 'scheduled', appointment_date: '2026-10-05', appointment_start_time: '14:00', appointment_end_time: '15:00', appointment_location: 'KLCC' };
const won = { ...booked, current_stage: 'sales', appointment_status: 'done', sales_parts_completed: ['social', 'factFind', 'presentation'], sales_outcome: 'successful', products_sold: [{ productName: 'Takaful Term80', amount: 5000 }] };
const at = (p: Partial<Record<keyof Prospect, unknown>>) => ({ date: p.appointment_date as string, start: '14:00', end: '15:00', location: 'KLCC' });

describe('what comes next', () => {
  it.each([
    ['new', {}],
    ['new', { appointment_status: 'not_done' }],
    ['unconfirmed', { appointment_status: 'not_done', appointment_date: '2026-10-05' }],
    ['booked', { appointment_status: 'scheduled' }],
    ['booked', { appointment_status: 'rescheduled' }],
    ['met', { appointment_status: 'done' }],
    ['paused', { appointment_status: 'kiv' }],
    ['paused', { appointment_status: 'declined' }],
    ['closed', { appointment_status: 'declined', sales_outcome: 'successful' }],
  ])('is %s for %o', (step, fields) => {
    expect(prospectStep(make(fields))).toBe(step);
  });
});

describe('contact details', () => {
  it('sends only what changed, so fixing a phone number on an old sale leaves the sale alone', () => {
    expect(contactUpdate(make(won), { name: 'Test Person', phone: '012-999 9999', email: '' })).toEqual({ phoneNum: '+60129999999' });
  });

  it('sends nothing when nothing changed', () => {
    expect(contactUpdate(make(won), { name: ' Test Person ', phone: '0123456789', email: '' })).toEqual({});
  });
});

describe('appointments', () => {
  it('marks a first booking as scheduled', () => {
    expect(appointmentUpdate(make(), { date: '2026-10-05', start: '14:00', end: '15:00', location: ' KLCC ' })).toEqual({
      appointmentDate: '2026-10-05', appointmentStartTime: '14:00', appointmentEndTime: '15:00', appointmentLocation: 'KLCC', appointmentStatus: 'scheduled', currentStage: 'appointment',
    });
  });

  it('confirms an appointment the old form saved without booking it', () => {
    expect(appointmentUpdate(make({ ...booked, appointment_status: 'not_done' }), at(booked))).toEqual({ appointmentStatus: 'scheduled' });
  });

  it('calls a new time a reschedule, and a new place only a new place', () => {
    expect(appointmentUpdate(make(booked), { ...at(booked), date: '2026-10-08' })).toEqual({ appointmentDate: '2026-10-08', appointmentStatus: 'rescheduled' });
    expect(appointmentUpdate(make(booked), { ...at(booked), location: 'Bangsar' })).toEqual({ appointmentLocation: 'Bangsar' });
    expect(appointmentUpdate(make(booked), at(booked))).toEqual({});
  });

  it.each(['done', 'kiv', 'declined'])('does not count a new time after %s as another first booking', status => {
    expect(appointmentUpdate(make({ ...booked, appointment_status: status }), { ...at(booked), date: '2026-10-08' }).appointmentStatus).toBe('rescheduled');
  });
});

describe('meeting and outcome', () => {
  const met = { ...booked, appointment_status: 'done' };

  it('saves the parts covered without an outcome', () => {
    expect(outcomeUpdate(make(met), { parts: ['factFind', 'social'], outcome: null, products: [], reason: '' })).toEqual({ salesMeetingStages: ['social', 'factFind'] });
  });

  it('records a no before the meeting is complete, with its reason', () => {
    expect(outcomeUpdate(make(met), { parts: ['social'], outcome: 'unsuccessful', products: [], reason: 'Unable to afford' })).toEqual({
      salesMeetingStages: ['social'], salesOutcome: 'unsuccessful', unsuccessfulReason: 'Unable to afford', currentStage: 'sales',
    });
  });

  it('replaces an outcome and clears the ACE when a sale falls through', () => {
    expect(outcomeUpdate(make(won), { parts: ['social', 'factFind', 'presentation'], outcome: 'unsuccessful', products: [{ productName: 'Takaful Term80', amount: 5000 }], reason: 'Needs more time' })).toEqual({
      products: [{ productName: 'Takaful Term80', amount: 0 }], salesOutcome: 'unsuccessful', unsuccessfulReason: 'Needs more time',
    });
  });

  it('corrects the ACE of a sale without sending the outcome again', () => {
    expect(outcomeUpdate(make(won), { parts: ['social', 'factFind', 'presentation'], outcome: 'successful', products: [{ productName: 'Takaful Term80', amount: 6000 }], reason: '' })).toEqual({
      products: [{ productName: 'Takaful Term80', amount: 6000 }],
    });
  });
});
