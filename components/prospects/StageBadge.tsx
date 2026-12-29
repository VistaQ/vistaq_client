import type { Prospect } from '../../types';
import { ProspectStage } from '../../types';
import { Badge } from '@/components/ui/badge';

export type ProspectStatus =
  | 'new_prospect'
  | 'appt_not_scheduled'
  | 'appt_scheduled'
  | 'appt_completed'
  | 'declined'
  | 'kiv'
  | 'successful'
  | 'non_successful';

export const STATUS: Record<ProspectStatus, { label: string; variant: 'success' | 'destructive' | 'warning' | 'info' | 'secondary' }> = {
  new_prospect:       { label: 'New prospect', variant: 'info' },
  appt_not_scheduled: { label: 'Not scheduled', variant: 'secondary' },
  appt_scheduled:     { label: 'Scheduled', variant: 'secondary' },
  appt_completed:     { label: 'Appointment completed', variant: 'secondary' },
  declined:           { label: 'Declined', variant: 'destructive' },
  kiv:                { label: 'KIV', variant: 'warning' },
  successful:         { label: 'Successful', variant: 'success' },
  non_successful:     { label: 'Non-successful', variant: 'destructive' },
};

/** A sales outcome outranks the appointment, and the appointment outranks the stage. */
export const getProspectStatus = (p: Prospect): ProspectStatus => {
  const { current_stage, appointment_status, sales_outcome } = p;
  if (sales_outcome === 'successful')   return 'successful';
  if (sales_outcome === 'unsuccessful') return 'non_successful';
  if (sales_outcome === 'kiv')          return 'kiv';
  if (appointment_status === 'done')    return 'appt_completed';
  if (appointment_status === 'declined') return 'declined';
  if (appointment_status === 'scheduled' || appointment_status === 'rescheduled') return 'appt_scheduled';
  if (appointment_status === 'kiv')     return 'kiv';
  if (appointment_status === 'not_done' || current_stage === ProspectStage.APPOINTMENT) return 'appt_not_scheduled';
  return 'new_prospect';
};

export function StageBadge({ prospect }: { prospect: Prospect }) {
  const status = getProspectStatus(prospect);
  const rescheduled = status === 'appt_scheduled' && prospect.appointment_status === 'rescheduled';
  return <Badge variant={STATUS[status].variant}>{rescheduled ? 'Rescheduled' : STATUS[status].label}</Badge>;
}
