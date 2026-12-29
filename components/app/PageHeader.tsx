import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';

interface PageHeaderProps {
  title: ReactNode;
  description?: ReactNode;
  /** Buttons and filters. They wrap under the title on phones. */
  actions?: ReactNode;
  /** A page one level up, or a handler when the level up is state rather than a route. */
  back?: { label: string; to?: string; onClick?: () => void };
}

/** The top of every page: one title, one optional sentence, and the page's actions. */
export function PageHeader({ title, description, actions, back }: PageHeaderProps) {
  const backClass = 'mb-2 -ml-1 inline-flex min-h-8 items-center pointer-coarse:min-h-11 gap-1.5 rounded-md px-1 text-sm font-medium text-muted-foreground hover:text-foreground';
  return (
    <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
      <div className="min-w-0">
        {back?.to && (
          <Link to={back.to} className={backClass}><ArrowLeft className="size-4" aria-hidden />{back.label}</Link>
        )}
        {back?.onClick && (
          <button type="button" onClick={back.onClick} className={backClass}><ArrowLeft className="size-4" aria-hidden />{back.label}</button>
        )}
        <h1 className="text-2xl leading-tight font-semibold tracking-tight">{title}</h1>
        {description && <p className="mt-1 max-w-prose text-sm text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}
