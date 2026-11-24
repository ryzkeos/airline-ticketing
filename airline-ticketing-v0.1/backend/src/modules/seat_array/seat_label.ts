const LABEL_PATTERN = /^(\d+)([A-Z]+)$/;

export function format_seat_label(row_number: number, letter: string): string {
  return `${row_number}${letter}`;
}

export function parse_seat_label(label: string): { row_number: number; letter: string } | null {
  const match = LABEL_PATTERN.exec(label.trim().toUpperCase());
  if (!match) return null;
  return { row_number: Number(match[1]), letter: match[2] as string };
}

/**
 * seat number order: by row number, then by letter. "2A" < "10A", "10B" < "10C".
 * labels that do not parse sort last, in plain text order.
 */
export function compare_seat_labels(a: string, b: string): number {
  const left = parse_seat_label(a);
  const right = parse_seat_label(b);
  if (!left && !right) return a < b ? -1 : a > b ? 1 : 0;
  if (!left) return 1;
  if (!right) return -1;
  if (left.row_number !== right.row_number) return left.row_number - right.row_number;
  if (left.letter.length !== right.letter.length) return left.letter.length - right.letter.length;
  return left.letter < right.letter ? -1 : left.letter > right.letter ? 1 : 0;
}
