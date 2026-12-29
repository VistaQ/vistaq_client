import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { Skeleton } from '@/components/ui/skeleton';

export interface Stat {
  label: string;
  /** `null` means the figure could not be loaded. It shows as a dash, never as 0. */
  value: ReactNode | null;
  hint?: ReactNode;
}

/** Related figures in one panel, split by hairlines. Use it instead of a row of separate cards. */
export function StatStrip({ stats, loading, className }: { stats: Stat[]; loading?: boolean; className?: string }) {
  return (
    <dl
      className={cn(
        'grid grid-cols-2 gap-px overflow-hidden rounded-xl bg-border ring-1 ring-border',
        stats.length === 3 ? 'sm:grid-cols-3' : 'lg:grid-cols-4',
        className,
      )}
    >
      {stats.map((s, i) => (
        <div
          key={s.label}
          className={cn('flex min-w-0 flex-col bg-card px-4 py-4 sm:px-5', i === stats.length - 1 && stats.length % 2 === 1 && 'max-sm:col-span-2')}
        >
          <dt className="text-sm text-muted-foreground">{s.label}</dt>
          <dd className="mt-1 text-xl font-semibold tracking-tight whitespace-nowrap tabular-nums sm:text-2xl">
            {loading ? <Skeleton className="my-1 h-6 w-20" /> : s.value ?? <span className="text-muted-foreground">–<span className="sr-only"> not available</span></span>}
          </dd>
          {s.hint && <dd className="mt-1 text-xs text-muted-foreground">{s.hint}</dd>}
        </div>
      ))}
    </dl>
  );
}
