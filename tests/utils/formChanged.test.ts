import { describe, it, expect } from 'vitest';
import { formChanged } from '../../utils/formChanged';

const before = { name: 'Falcons', leader: null as string | null, members: ['amy', 'eve'] };

describe('formChanged', () => {
  it.each([
    ['nothing changed', { ...before }],
    ['someone was unticked and ticked again', { ...before, members: ['eve', 'amy'] }],
    ['an empty box was typed in and cleared', { ...before, leader: '' }],
  ])('is false when %s', (_what, now) => {
    expect(formChanged(before, now)).toBe(false);
  });

  it.each([
    ['text was typed', { ...before, name: 'Falcons 2' }],
    ['someone was swapped', { ...before, members: ['amy', 'fay'] }],
    ['a list was emptied', { ...before, members: [] }],
  ])('is true when %s', (_what, now) => {
    expect(formChanged(before, now)).toBe(true);
  });
});
