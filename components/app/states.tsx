import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { TriangleAlert } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { retryHint, withReference, type Failure } from '@/services/apiClient';
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';

interface LoadErrorProps {
  title: string;
  /** What failed, or a list when several requests feed the same message. A server error then shows its reference. */
  error?: Failure | Failure[];
  children?: ReactNode;
  onRetry?: () => void;
  className?: string;
}

/** A request failed. Always say what is missing, so nobody reads a failure as "no data". */
export function LoadError({ title, error, children, onRetry, className }: LoadErrorProps) {
  const errors = [error].flat();
  return (
    <Alert variant="destructive" className={className}>
      <TriangleAlert aria-hidden />
      <AlertTitle>{title}</AlertTitle>
      <AlertDescription>
        {children ?? retryHint(...errors)}<span className="wrap-anywhere">{withReference('', ...errors)}</span>
        {onRetry && <Button type="button" variant="outline" size="sm" className="mt-2 flex text-foreground" onClick={onRetry}>Try again</Button>}
      </AlertDescription>
    </Alert>
  );
}

/** The request worked and there is nothing to show. Say what would appear here and how to add it. */
export function EmptyState({ icon: Icon, title, children, action, className }: { icon?: LucideIcon; title: string; children?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <Empty className={cn('py-12', className)}>
      <EmptyHeader>
        {Icon && <EmptyMedia variant="icon"><Icon aria-hidden /></EmptyMedia>}
        <EmptyTitle>{title}</EmptyTitle>
        {children && <EmptyDescription>{children}</EmptyDescription>}
      </EmptyHeader>
      {action && <EmptyContent>{action}</EmptyContent>}
    </Empty>
  );
}
