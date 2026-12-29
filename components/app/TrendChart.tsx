import { CartesianGrid, Line, LineChart, XAxis, YAxis } from 'recharts';
import { cn } from '@/lib/utils';
import { ChartContainer, ChartTooltip, ChartTooltipContent } from '@/components/ui/chart';
import { Skeleton } from '@/components/ui/skeleton';
import { Toggle } from '@/components/ui/toggle';

export interface Series { key: string; label: string; color: string }

/** One month. `month` is the axis label, and each series has its value under its own key. */
export type TrendPoint = Record<string, string | number | null>;

const compact = new Intl.NumberFormat('en-MY', { notation: 'compact', maximumFractionDigits: 1 });

interface TrendChartProps {
  title: string; period: string; data: TrendPoint[]; series: Series[]; shown: Set<string>; onToggle: (key: string) => void;
  format: (v: number) => string; emptyText: string; loading: boolean;
}

/** Lines by month, in one unit. The buttons choose the lines and double as the legend. A `null` month ends the line. */
export function TrendChart({ title, period, data, series, shown, onToggle, format, emptyText, loading }: TrendChartProps) {
  const lines = series.filter(s => shown.has(s.key));
  const hasPoints = lines.some(s => data.some(d => d[s.key] != null));
  return (
    <div className="flex min-w-0 flex-col">
      <h3 className="mb-2 text-sm font-medium">{title}</h3>
      {series.length > 1 && <div role="group" aria-label={`Lines on the chart: ${title}`} className="mb-4 flex flex-wrap gap-1">
        {series.map(s => {
          const on = shown.has(s.key);
          return (
            <Toggle key={s.key} pressed={on} onPressedChange={() => onToggle(s.key)} className={cn('gap-2', !on && 'text-muted-foreground')}>
              <span aria-hidden className="size-2.5 rounded-full border-2" style={{ borderColor: s.color, backgroundColor: on ? s.color : 'transparent' }} />
              {s.label}
            </Toggle>
          );
        })}
      </div>}
      {loading ? <Skeleton className="mt-auto h-64 w-full" /> : !hasPoints ? (
        <p className="mt-auto flex h-64 items-center justify-center rounded-lg bg-muted px-6 text-center text-sm text-muted-foreground">
          {lines.length === 0 ? 'Choose a figure above to plot it.' : emptyText}
        </p>
      ) : (
        <ChartContainer
          config={Object.fromEntries(series.map(s => [s.key, { label: s.label, color: s.color }]))}
          role="group"
          aria-label={`Line chart of ${lines.map(s => s.label).join(', ')} by month, ${period}`}
          className="mt-auto aspect-auto h-64 w-full"
        >
          <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} />
            <XAxis dataKey="month" tickLine={false} axisLine={false} tickMargin={8} minTickGap={12} interval="preserveStartEnd" />
            <YAxis width={44} tickLine={false} axisLine={false} allowDecimals={false} tickFormatter={v => compact.format(v)} />
            <ChartTooltip
              content={
                <ChartTooltipContent
                  formatter={(value, name, item) => (
                    <>
                      <span aria-hidden className="size-2.5 rounded-full" style={{ backgroundColor: item.color }} />
                      <span className="text-muted-foreground">{name}</span>
                      <span className="ml-auto pl-4 font-medium text-foreground tabular-nums">{format(Number(value))}</span>
                    </>
                  )}
                />
              }
            />
            {lines.map(s => (
              <Line
                key={s.key} dataKey={s.key} name={s.label} type="monotone" stroke={s.color} strokeWidth={2}
                dot={{ r: 3, fill: s.color, strokeWidth: 0 }} activeDot={{ r: 5, strokeWidth: 0 }} isAnimationActive={false}
              />
            ))}
          </LineChart>
        </ChartContainer>
      )}
    </div>
  );
}
