export type CsvCell = string | number | null | undefined;

/**
 * one csv cell. quotes and commas are escaped. a text cell that starts with = + - @ or a control
 * character would be run as a formula by a spreadsheet, so it gets a leading quote. real numbers are left alone.
 */
export function csv_cell(value: CsvCell): string {
  if (value === null || value === undefined) return "";
  let text = String(value);
  if (typeof value === "string" && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function to_csv(headers: readonly string[], rows: readonly (readonly CsvCell[])[]): string {
  return [headers, ...rows].map((row) => row.map(csv_cell).join(",")).join("\r\n") + "\r\n";
}

/** cents as a plain amount like 1234.50, for exports. */
export const cents_text = (cents: number) => (cents / 100).toFixed(2);
