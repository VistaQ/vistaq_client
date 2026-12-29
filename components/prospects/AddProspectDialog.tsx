import { useEffect, useRef, useState } from 'react';
import { CircleCheck } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useData } from '../../context/DataContext';
import type { Prospect } from '../../types';
import { fullPhone } from '../../utils/phone';
import type { ContactValues } from '../../utils/prospectFlow';
import { retryHint, withReference } from '../../services/apiClient';
import { FormDialog } from '@/components/app/FormDialog';
import { Button } from '@/components/ui/button';
import { useContactForm } from './ContactFields';

const BLANK: ContactValues = { name: '', phone: '', email: '' };

/** Name, phone and email, then a choice of what to do next. `linkState` lets the new prospect's page lead back to this list. */
export function AddProspectDialog({ onClose, linkState }: { onClose: () => void; linkState?: object }) {
  const { addProspect } = useData();
  const navigate = useNavigate();
  const form = useContactForm(BLANK);
  const [added, setAdded] = useState<Prospect | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const message = useRef<HTMLParagraphElement>(null);

  // Saving and "Add another" swap what the dialog holds, so focus moves to what took its place.
  const opened = useRef(false);
  useEffect(() => {
    if (added) message.current?.focus();
    else if (opened.current) form.focusFirst();
    opened.current = true;
  }, [added]);

  const save = async () => {
    if (!form.validate()) return;
    setSaving(true);
    setError(null);
    try {
      const email = form.values.email.trim();
      setAdded(await addProspect({ fullName: form.values.name.trim(), phoneNum: fullPhone(form.values.phone), ...(email && { email }) }));
    } catch (e) {
      setError(withReference(`The prospect wasn't saved. ${retryHint(e)}`, e));
    } finally {
      setSaving(false);
    }
  };

  const addAnother = () => { form.reset(); setAdded(null); };

  // One dialog throughout: closing one and opening the next at once would tangle their history entries.
  return (
    <FormDialog
      title={added ? 'Prospect added' : 'Add prospect'}
      dirty={!added && form.dirty} saving={saving} error={error}
      submitLabel={added ? 'Book appointment' : 'Save'}
      // Replaces the dialog's own history entry, so Back leads to the list.
      onSubmit={added ? () => navigate(`/prospects/${added.id}`, { replace: true, state: { ...linkState, book: true } }) : save}
      secondary={added && <Button type="button" variant="outline" onClick={addAnother}>Add another</Button>}
      onClose={onClose}
    >
      {added ? (
        <p ref={message} tabIndex={-1} className="flex items-start gap-2 outline-none">
          <CircleCheck className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
          <span className="min-w-0 break-words"><span className="font-medium">{added.prospect_name}</span> is on your list. You can book the appointment now, or later from their page.</span>
        </p>
      ) : form.fields}
    </FormDialog>
  );
}
