import { useState } from 'react';
import type { Prospect, ProspectUpdateBody } from '../../types';
import { localPhone } from '../../utils/phone';
import { contactUpdate } from '../../utils/prospectFlow';
import { retryHint, withReference } from '../../services/apiClient';
import { FormDialog } from '@/components/app/FormDialog';
import { useContactForm } from './ContactFields';

export function ContactDialog({ prospect: current, onSave, onClose }: {
  prospect: Prospect;
  onSave: (body: ProspectUpdateBody) => Promise<void>;
  onClose: () => void;
}) {
  // The record as it was when this opened. It changes underneath just before the dialog closes.
  const [prospect] = useState(current);
  const [initial] = useState(() => ({ name: prospect.prospect_name, phone: localPhone(prospect.prospect_phone), email: prospect.prospect_email ?? '' }));
  const form = useContactForm(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    if (!form.validate()) return;
    setSaving(true);
    setError(null);
    try {
      await onSave(contactUpdate(prospect, form.values));
      onClose();
    } catch (e) {
      setError(withReference(`The details weren't saved. ${retryHint(e)}`, e));
      setSaving(false);
    }
  };

  return (
    <FormDialog title="Edit contact details" dirty={form.dirty} saving={saving} error={error} submitLabel="Save changes" onSubmit={save} onClose={onClose}>
      {form.fields}
    </FormDialog>
  );
}
