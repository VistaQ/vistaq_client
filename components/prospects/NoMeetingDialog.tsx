import { useState } from 'react';
import type { Prospect, ProspectUpdateBody } from '../../types';
import { noMeetingUpdate } from '../../utils/prospectFlow';
import { retryHint, withReference } from '../../services/apiClient';
import { FormDialog } from '@/components/app/FormDialog';
import { FieldError } from '@/components/ui/field';
import { ChoiceList } from './ChoiceList';

/** For an appointment that fell through, or a prospect who doesn't want one now. */
export function NoMeetingDialog({ prospect: current, title, onSave, onClose, onCloseAutoFocus }: {
  prospect: Prospect;
  title: string;
  onSave: (body: ProspectUpdateBody) => Promise<void>;
  onClose: () => void;
  onCloseAutoFocus?: (event: Event) => void;
}) {
  // The record as it was when this opened. It changes underneath just before the dialog closes.
  const [prospect] = useState(current);
  const [choice, setChoice] = useState<'kiv' | 'declined' | ''>('');
  const [missing, setMissing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    if (!choice) { setMissing(true); return; }
    setSaving(true);
    setError(null);
    try {
      await onSave(noMeetingUpdate(prospect, choice));
      onClose();
    } catch (e) {
      setError(withReference(`This wasn't saved. ${retryHint(e)}`, e));
      setSaving(false);
    }
  };

  return (
    <FormDialog title={title} description="What happens next with this prospect?" dirty={choice !== ''} saving={saving} error={error} submitLabel="Save" onSubmit={save} onClose={onClose} onCloseAutoFocus={onCloseAutoFocus}>
      <div className="flex flex-col gap-2">
        <ChoiceList
          label="What happens next" value={choice} onChange={v => { setChoice(v); setMissing(false); }}
          invalid={missing} describedBy={missing ? 'no-meeting-error' : undefined}
          choices={[
            { value: 'kiv', label: 'KIV', hint: 'Keep them in view and follow up later.' },
            { value: 'declined', label: 'Declined', hint: "They don't want to meet." },
          ]}
        />
        <FieldError id="no-meeting-error">{missing && 'Choose one.'}</FieldError>
      </div>
    </FormDialog>
  );
}
