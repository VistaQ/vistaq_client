import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Spinner } from '@/components/ui/spinner';
import { confirm } from '@/components/app/confirm';

interface FormDialogProps {
  title: ReactNode;
  description?: ReactNode;
  /** True once something was typed or changed. Closing then asks first. */
  dirty: boolean;
  saving: boolean;
  /** Why the last save failed. What was typed stays. */
  error?: string | null;
  /** Something to know before saving that doesn't stop it. */
  warning?: string | null;
  submitLabel: string;
  onSubmit: () => void;
  onClose: () => void;
  /** Takes the place of Cancel. */
  secondary?: ReactNode;
  /** Runs when the dialog has closed. Call `preventDefault` to send focus somewhere other than the button that opened it. */
  onCloseAutoFocus?: (event: Event) => void;
  className?: string;
  children: ReactNode;
}

/**
 * A form in a pop-up. Enter saves. X, Escape, a tap outside and the phone's Back button all close it,
 * and all of them ask first when something typed would be lost.
 */
export function FormDialog({ title, description, dirty, saving, error, warning, submitLabel, onSubmit, onClose, secondary, onCloseAutoFocus, className, children }: FormDialogProps) {
  const asking = useRef(false);

  const requestClose = async () => {
    if (saving || asking.current) return;
    if (dirty) {
      asking.current = true;
      const discard = await confirm({ title: 'Discard your changes?', description: "What you entered hasn't been saved.", action: 'Discard', dismiss: 'Keep editing', destructive: true });
      asking.current = false;
      if (!discard) return;
    }
    onClose();
  };
  const latest = useRef(requestClose);
  useEffect(() => { latest.current = requestClose; });

  // The dialog gets a history entry of its own, so Back closes it instead of leaving the page.
  useEffect(() => {
    const hold = () => window.history.pushState({ ...window.history.state, formDialog: true }, '');
    const onBack = () => { hold(); latest.current(); };
    hold();
    window.addEventListener('popstate', onBack);
    return () => {
      window.removeEventListener('popstate', onBack);
      // Not set when saving already moved on to another page.
      if (window.history.state?.formDialog) window.history.back();
    };
  }, []);

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  return (
    <Dialog open onOpenChange={open => { if (!open) requestClose(); }}>
      <DialogContent
        className={className}
        onCloseAutoFocus={onCloseAutoFocus}
        onInteractOutside={e => { if ((e.target as Element).closest?.('[data-sonner-toaster]')) e.preventDefault(); }}
        {...(description ? {} : { 'aria-describedby': undefined })}
      >
        <DialogHeader className="border-b">
          <DialogTitle className="break-words">{title}</DialogTitle>
          {description && <DialogDescription className="break-words">{description}</DialogDescription>}
        </DialogHeader>
        <form
          noValidate
          className="flex min-h-0 flex-1 flex-col"
          onSubmit={e => { e.preventDefault(); if (!saving) onSubmit(); }}
          // Someone pressing Enter in a search box is still choosing, not saving.
          onKeyDown={e => { if (e.key === 'Enter' && (e.target as HTMLElement).matches('input[type="search"]')) e.preventDefault(); }}
        >
          <DialogBody className="flex flex-col gap-5 pt-5">{children}</DialogBody>
          <DialogFooter className="flex-row flex-wrap items-center justify-end gap-2">
            {error ? <p role="alert" className="w-full text-sm text-destructive">{error}</p>
              : warning && <p role="alert" className="w-full rounded-lg bg-warning-soft px-3 py-2 text-sm text-warning">{warning}</p>}
            {secondary ?? <Button type="button" variant="outline" onClick={requestClose}>Cancel</Button>}
            <Button type="submit" disabled={saving}>{saving && <Spinner />}{saving ? 'Saving' : submitLabel}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
