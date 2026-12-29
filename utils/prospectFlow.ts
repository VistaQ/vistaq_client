import type { Prospect, ProspectUpdateBody } from '../types';
import { fullPhone } from './phone';

/**
 * What a prospect needs next, and what each action sends.
 *
 * The backend reacts to what a save contains, so every save holds one action and only the fields it changed:
 * - `appointmentStatus: 'done'` and `salesOutcome: 'successful'` stamp today's date each time they are sent. Sending
 *   them again with a phone number would move an old sale into this month.
 * - Points are awarded once per save. A meeting and a sale in one save only earn the points for the meeting.
 * - Points are awarded each time the status becomes `scheduled`, so only a first booking sends it.
 * - An outcome, an email or a date can be replaced but not cleared.
 */

export type MeetingPart = 'social' | 'factFind' | 'presentation';
export type Outcome = 'successful' | 'kiv' | 'unsuccessful';

export const MEETING_PARTS: { key: MeetingPart; label: string }[] = [
  { key: 'social', label: 'Social' },
  { key: 'factFind', label: 'Fact find' },
  { key: 'presentation', label: 'Presentation' },
];

/**
 * - `new`: never booked
 * - `unconfirmed`: has a date but no booking. The old form saved these, on purpose or not.
 * - `booked`: scheduled or rescheduled
 * - `paused`: the appointment was declined or kept in view
 * - `met`: the meeting took place and has no outcome yet
 * - `closed`: has an outcome, which outranks everything before it
 */
export type ProspectStep = 'new' | 'unconfirmed' | 'booked' | 'paused' | 'met' | 'closed';

export function prospectStep(p: Prospect): ProspectStep {
  if (p.sales_outcome) return 'closed';
  switch (p.appointment_status) {
    case 'scheduled':
    case 'rescheduled': return 'booked';
    case 'done': return 'met';
    case 'kiv':
    case 'declined': return 'paused';
    default: return p.appointment_date ? 'unconfirmed' : 'new';
  }
}

export const partsCovered = (p: Prospect): MeetingPart[] =>
  MEETING_PARTS.map(m => m.key).filter(key => (p.sales_parts_completed ?? []).includes(key));

export const totalAce = (p: Prospect): number => (p.products_sold ?? []).reduce((sum, item) => sum + (item.amount || 0), 0);

// ─── Contact ────────────────────────────────────────────────────────────────

export interface ContactValues { name: string; phone: string; email: string }

export function contactUpdate(p: Prospect, v: ContactValues): ProspectUpdateBody {
  const body: ProspectUpdateBody = {};
  const name = v.name.trim();
  const phone = fullPhone(v.phone);
  const email = v.email.trim();
  if (name && name !== p.prospect_name) body.fullName = name;
  if (phone && phone !== p.prospect_phone) body.phoneNum = phone;
  if (email && email !== p.prospect_email) body.email = email;
  return body;
}

// ─── Appointment ────────────────────────────────────────────────────────────

export interface AppointmentValues { date: string; start: string; end: string; location: string }

export const appointmentOf = (p: Prospect): AppointmentValues => ({
  date: p.appointment_date?.slice(0, 10) ?? '',
  start: p.appointment_start_time?.slice(0, 5) ?? '',
  end: p.appointment_end_time?.slice(0, 5) ?? '',
  location: p.appointment_location ?? '',
});

export function appointmentUpdate(p: Prospect, v: AppointmentValues): ProspectUpdateBody {
  const old = appointmentOf(p);
  const step = prospectStep(p);
  const body: ProspectUpdateBody = {};
  if (v.date !== old.date) body.appointmentDate = v.date;
  if (v.start !== old.start) body.appointmentStartTime = v.start;
  if (v.end !== old.end) body.appointmentEndTime = v.end;
  const moved = Object.keys(body).length > 0;
  if (v.location.trim() !== old.location) body.appointmentLocation = v.location.trim();

  if (step === 'booked') {
    if (moved && p.appointment_status !== 'rescheduled') body.appointmentStatus = 'rescheduled';
  } else {
    // Booked before, then met, declined or kept in view: a new time is a reschedule, not another first booking.
    body.appointmentStatus = old.date && step !== 'unconfirmed' ? 'rescheduled' : 'scheduled';
  }
  if (Object.keys(body).length > 0 && p.current_stage === 'prospect') body.currentStage = 'appointment';
  return body;
}

const reachAppointment = (p: Prospect): ProspectUpdateBody => (p.current_stage === 'prospect' ? { currentStage: 'appointment' } : {});

export const metUpdate = (p: Prospect): ProspectUpdateBody => ({ appointmentStatus: 'done', ...reachAppointment(p) });

export const noMeetingUpdate = (p: Prospect, status: 'kiv' | 'declined'): ProspectUpdateBody => ({ appointmentStatus: status, ...reachAppointment(p) });

// ─── Meeting and outcome ────────────────────────────────────────────────────

export interface ProductValues { productName: string; amount: number }
export interface OutcomeValues { parts: MeetingPart[]; outcome: Outcome | null; products: ProductValues[]; reason: string }

export function outcomeUpdate(p: Prospect, v: OutcomeValues): ProspectUpdateBody {
  const body: ProspectUpdateBody = {};
  const parts = MEETING_PARTS.map(m => m.key).filter(key => v.parts.includes(key));
  if (parts.join() !== partsCovered(p).join()) body.salesMeetingStages = parts;
  if (!v.outcome) return body;

  // Only a sale has an ACE amount, so a product that was only proposed never counts towards the figures.
  const products = v.products
    .filter(item => item.productName || item.amount)
    .map(item => ({ productName: item.productName, amount: v.outcome === 'successful' ? item.amount : 0 }));
  const before = (p.products_sold ?? []).map(({ productName, amount }) => ({ productName, amount }));
  if (JSON.stringify(products) !== JSON.stringify(before.filter(item => item.productName || item.amount))) body.products = products;

  const changed = v.outcome !== p.sales_outcome;
  if (changed) {
    body.salesOutcome = v.outcome;
    if (p.current_stage !== 'sales') body.currentStage = 'sales';
  }
  const reason = v.reason.trim();
  if (v.outcome === 'unsuccessful' && (changed || reason !== p.unsuccessful_reason)) body.unsuccessfulReason = reason;
  return body;
}

/** A client can say no at any point. A sale, or keeping them in view, needs the whole meeting first. */
export const needsWholeMeeting = (outcome: Outcome | null): boolean => outcome === 'successful' || outcome === 'kiv';
