import type { ComponentProps } from 'react';
import { Search } from 'lucide-react';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group';

/** A search box with a real label for screen readers. The placeholder says what can be searched. */
export function SearchInput({ label, className, ...props }: { label: string } & ComponentProps<'input'>) {
  return (
    <InputGroup className={className}>
      <InputGroupAddon><Search aria-hidden /></InputGroupAddon>
      <InputGroupInput type="search" aria-label={label} {...props} />
    </InputGroup>
  );
}
