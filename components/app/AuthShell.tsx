import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { APP_VERSION } from '../../constants/tokens';

const NAVY_LINK = 'rounded-sm font-medium text-white underline underline-offset-4 outline-offset-2 hover:no-underline';

interface AuthShellProps {
  line: string;
  title: string;
  /** The way to the other page: sign in or register. */
  other: { question: string; to: string; label: string };
  children: ReactNode;
}

/** The frame Login and Signup share. The logo's lettering is white, so it sits on the sidebar navy. */
export function AuthShell({ line, title, other, children }: AuthShellProps) {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-6 bg-sidebar px-4 py-10 text-sm text-sidebar-foreground">
      <div className="flex flex-col items-center gap-3 text-center">
        <img src="/vistaq-logo.png" alt="VistaQ" className="h-12 w-auto" />
        <p>{line}</p>
      </div>
      <Card className="w-full max-w-sm [--card-spacing:--spacing(5)] sm:[--card-spacing:--spacing(6)]">
        <CardHeader>
          <CardTitle role="heading" aria-level={1} className="text-xl tracking-tight">{title}</CardTitle>
        </CardHeader>
        <CardContent>{children}</CardContent>
      </Card>
      <div className="flex flex-col items-center gap-3 text-center">
        <p>{other.question} <Link to={other.to} className={NAVY_LINK}>{other.label}</Link></p>
        <p>Need help? <Link to="/support" className={NAVY_LINK}>Contact support</Link></p>
        <p className="text-xs">Version {APP_VERSION}</p>
      </div>
    </main>
  );
}
