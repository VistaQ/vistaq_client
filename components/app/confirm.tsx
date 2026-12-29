import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';

interface ConfirmOptions {
  title: string;
  description?: ReactNode;
  /** Names the action, for example "Delete user". Never "OK" or "Yes". */
  action: string;
  /** The other button. Set it when "Cancel" could be misread, as in "Cancel session". */
  dismiss?: string;
  destructive?: boolean;
}
type Request = ConfirmOptions & { resolve: (ok: boolean) => void };

let show: ((r: Request) => void) | null = null;

/** Asks before something that can't be undone. Resolves to true only when the person agrees. */
export function confirm(options: ConfirmOptions): Promise<boolean> {
  return new Promise(resolve => {
    if (show) show({ ...options, resolve });
    else resolve(window.confirm(options.title));
  });
}

/** Mounted once in App. */
export function ConfirmHost() {
  const [request, setRequest] = useState<Request | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    show = r => { setRequest(r); setOpen(true); };
    return () => { show = null; };
  }, []);

  const answer = (ok: boolean) => { request?.resolve(ok); setOpen(false); };

  return (
    <AlertDialog open={open} onOpenChange={o => { if (!o) answer(false); }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{request?.title}</AlertDialogTitle>
          {request?.description && <AlertDialogDescription>{request.description}</AlertDialogDescription>}
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{request?.dismiss ?? 'Cancel'}</AlertDialogCancel>
          <AlertDialogAction variant={request?.destructive ? 'destructive' : 'default'} onClick={() => answer(true)}>{request?.action}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
