/** RM 3,025,827. Whole ringgit unless `decimals` is given. */
export function formatRM(value: number | null | undefined, decimals = 0): string {
  return `RM ${(value ?? 0).toLocaleString('en-MY', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}`;
}

/** 295 → "295", 12345 → "12,345". */
export function formatNumber(value: number | null | undefined): string {
  return (value ?? 0).toLocaleString('en-MY');
}

/** One CSV value, quoted only when a comma, quote or line break would otherwise break the columns. */
export function csvCell(value: unknown): string {
  const text = String(value ?? '');
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}
