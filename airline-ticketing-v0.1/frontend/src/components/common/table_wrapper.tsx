import { useLayoutEffect, useRef, type ReactNode } from "react";

interface TableWrapperProps {
  /** names the scroll area for screen readers */
  label: string;
  children: ReactNode;
}

const SHORT_TEXT = 20;

/** a cell is short when it holds a button, icon or tag, or a brief value. numbers and dates are short too. */
function is_short(cell: HTMLTableCellElement): boolean {
  if (cell.colSpan > 1) return true;
  if (cell.classList.contains("truncate")) return false;
  if (cell.classList.contains("numeric")) return true;
  if (cell.querySelector("button, .btn, svg, .status_badge, .role_badge")) return true;
  return (cell.textContent ?? "").trim().length <= SHORT_TEXT;
}

/** centers a column when every value in it is short, left aligns it otherwise. */
function align_columns(root: HTMLElement) {
  for (const table of Array.from(root.querySelectorAll("table"))) {
    const rows = Array.from(table.rows);
    const width = Math.max(0, ...rows.map((row) => row.cells.length));
    for (let column = 0; column < width; column += 1) {
      const cells = rows.map((row) => row.cells[column]).filter((cell): cell is HTMLTableCellElement => Boolean(cell));
      const body = cells.filter((cell) => cell.tagName === "TD");
      const centered = body.length === 0 || body.every(is_short);
      for (const cell of cells) cell.dataset.align = centered ? "center" : "left";
    }
  }
}

/**
 * every table goes inside this. the wrapper scrolls on both axes, the page never does.
 * it is focusable so keyboard users can scroll it with the arrow keys.
 */
export function TableWrapper({ label, children }: TableWrapperProps) {
  const root = useRef<HTMLDivElement>(null);
  // runs after every render, so new rows are aligned before they are painted
  useLayoutEffect(() => {
    if (root.current) align_columns(root.current);
  });
  return (
    <div className="table_wrapper" role="region" aria-label={label} tabIndex={0} ref={root}>
      {children}
    </div>
  );
}
