import { useRef, useState } from 'react';
import { isValidPhone, localPhone } from '../../utils/phone';
import type { ContactValues } from '../../utils/prospectFlow';
import { Field, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from '@/components/ui/input-group';

type ContactErrors = Partial<Record<keyof ContactValues, string>>;
const FIELDS: (keyof ContactValues)[] = ['name', 'phone', 'email'];

function check(v: ContactValues, initial: ContactValues): ContactErrors {
  const errors: ContactErrors = {};
  if (!v.name.trim()) errors.name = 'Enter their name.';
  else if (/\d/.test(v.name)) errors.name = "A name can't contain numbers.";

  // A number saved earlier is only checked once someone changes it, so an old one can't block a new email.
  if (!v.phone.trim()) errors.phone = 'Enter their phone number.';
  else if (v.phone !== initial.phone && !isValidPhone(v.phone)) errors.phone = 'Enter a Malaysian number, for example 012-345 6789.';

  if (v.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email.trim())) errors.email = 'Enter an email like name@example.com.';
  else if (!v.email.trim() && initial.email) errors.email = "An email can be changed but not removed.";
  return errors;
}

/** Name, phone and email, shared by "Add prospect" and "Edit contact details". */
export function useContactForm(initial: ContactValues) {
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState<ContactErrors>({});
  const refs = useRef<Partial<Record<keyof ContactValues, HTMLInputElement | null>>>({});

  const change = (key: keyof ContactValues, value: string) => {
    setValues(v => ({ ...v, [key]: value }));
    setErrors(({ [key]: _fixed, ...rest }) => rest);
  };
  // Leaving one field reports on that field only. An empty one is left for the save, so tabbing past it is quiet.
  const leave = (key: keyof ContactValues) => {
    const tidy = key === 'phone' ? { ...values, phone: localPhone(values.phone) } : values;
    if (tidy.phone !== values.phone) setValues(tidy);
    const message = tidy[key].trim() ? check(tidy, initial)[key] : undefined;
    setErrors(({ [key]: _old, ...rest }) => (message ? { ...rest, [key]: message } : rest));
  };
  const validate = () => {
    const found = check(values, initial);
    setErrors(found);
    refs.current[FIELDS.find(key => found[key])!]?.focus();
    return Object.keys(found).length === 0;
  };
  const reset = () => { setValues(initial); setErrors({}); };

  const inputProps = (key: keyof ContactValues) => ({
    id: `contact-${key}`,
    ref: (el: HTMLInputElement | null) => { refs.current[key] = el; },
    value: values[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => change(key, e.target.value),
    onBlur: () => leave(key),
    autoComplete: 'off',
    'aria-invalid': !!errors[key],
    'aria-describedby': errors[key] ? `contact-${key}-error` : undefined,
  });

  const fields = (
    <>
      <Field data-invalid={!!errors.name}>
        <FieldLabel htmlFor="contact-name">Full name</FieldLabel>
        <Input {...inputProps('name')} autoCapitalize="words" />
        <FieldError id="contact-name-error">{errors.name}</FieldError>
      </Field>
      <Field data-invalid={!!errors.phone}>
        <FieldLabel htmlFor="contact-phone">Phone number</FieldLabel>
        <InputGroup>
          <InputGroupAddon><InputGroupText>+60</InputGroupText></InputGroupAddon>
          <InputGroupInput {...inputProps('phone')} type="tel" placeholder="12 345 6789" />
        </InputGroup>
        <FieldError id="contact-phone-error">{errors.phone}</FieldError>
      </Field>
      <Field data-invalid={!!errors.email}>
        <FieldLabel htmlFor="contact-email">Email address <span className="font-normal text-muted-foreground">(optional)</span></FieldLabel>
        <Input {...inputProps('email')} type="email" placeholder="client@email.com" />
        <FieldError id="contact-email-error">{errors.email}</FieldError>
      </Field>
    </>
  );

  const focusFirst = () => refs.current.name?.focus();

  return { values, fields, validate, reset, focusFirst, dirty: FIELDS.some(key => values[key] !== initial[key]) };
}
