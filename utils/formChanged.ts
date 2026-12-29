const plain = (value: unknown): string => JSON.stringify(Array.isArray(value) ? [...value].sort() : value ?? '');

/**
 * Whether a form holds something that would be lost by closing it. Lists are compared without their
 * order, so ticking someone off and on again isn't a change, and an empty box equals a missing value.
 */
export function formChanged<T extends object>(before: T, now: T): boolean {
  const keys = new Set([...Object.keys(before), ...Object.keys(now)]) as Set<keyof T>;
  return [...keys].some(key => plain(before[key]) !== plain(now[key]));
}
