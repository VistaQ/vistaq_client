/** RM 3,025,827. Whole ringgit unless `decimals` is given. */
export function formatRM(value: number | null | undefined, decimals = 0): string {
  return `RM ${(value ?? 0).toLocaleString('en-MY', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}`;
}

/** Whole ringgit, with sen only when there are some: RM 5,000 or RM 5,000.50. */
export const formatMoney = (value: number): string => formatRM(value, Number.isInteger(value) ? 0 : 2);

/** 295 → "295", 12345 → "12,345". */
export function formatNumber(value: number | null | undefined): string {
  return (value ?? 0).toLocaleString('en-MY');
}

/** One CSV value, quoted only when a comma, quote or line break would otherwise break the columns. */
export function csvCell(value: unknown): string {
  const text = String(value ?? '');
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}
