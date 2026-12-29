/**
 * Design Tokens — single source of truth for JS-accessible design values.
 * Tailwind color tokens live in index.css. Use these for non-Tailwind contexts
 * (Recharts fills, inline styles, conditional class lookups).
 */

// ---------------------------------------------------------------------------
// App Version
// ---------------------------------------------------------------------------
/** A new version shows "What's new" once more to everyone, so update the list in WhatsNewModal with it. */
export const APP_VERSION = '4.0';

// ---------------------------------------------------------------------------
// Calendar / Item Type Styles
// Used by MyCalendar.tsx TYPE_CONFIG — import from here instead of redefining.
// ---------------------------------------------------------------------------
export type CalItemType = 'event' | 'coaching' | 'appointment';

/** A small mark for each kind, told apart by shape as well as colour. Show it with its label or a legend. */
export const ITEM_TYPE_STYLES: Record<CalItemType, { dot: string; label: string }> = {
  event:       { dot: 'rounded-full bg-chart-1', label: 'Event' },
  coaching:    { dot: 'rounded-[2px] bg-chart-3', label: 'Coaching' },
  appointment: { dot: 'rotate-45 rounded-[1px] bg-chart-4', label: 'Appointment' },
};

export const CANCELLED_ITEM_STYLE = { dot: 'rounded-full border-[1.5px] border-destructive', label: 'Cancelled' };

// ---------------------------------------------------------------------------
// Achievement levels on My Points, lowest first. Fixed here: admins can't change them in the app.
// ---------------------------------------------------------------------------
export const BADGE_TIERS = [
  { id: 'b1', name: 'Foundation', level: 1, threshold: 0,     color: 'text-gray-500',   bg: 'bg-gray-100'   },
  { id: 'b2', name: 'Momentum',   level: 2, threshold: 1000,  color: 'text-blue-500',   bg: 'bg-blue-100'   },
  { id: 'b3', name: 'Bronze',     level: 3, threshold: 2500,  color: 'text-amber-700',  bg: 'bg-amber-100'  },
  { id: 'b4', name: 'Silver',     level: 4, threshold: 5000,  color: 'text-slate-400',  bg: 'bg-slate-100'  },
  { id: 'b5', name: 'Gold',       level: 5, threshold: 9000,  color: 'text-yellow-500', bg: 'bg-yellow-100' },
  { id: 'b6', name: 'Platinum',   level: 6, threshold: 14000, color: 'text-indigo-400', bg: 'bg-indigo-100' },
  { id: 'b7', name: 'Pinnacle',   level: 7, threshold: 20000, color: 'text-purple-600', bg: 'bg-purple-100' },
  { id: 'b8', name: 'Achiever',   level: 8, threshold: 28000, color: 'text-yellow-600', bg: 'bg-gray-900'   },
];
