import type { ReactNode } from "react";

interface TableWrapperProps {
  /** names the scroll area for screen readers */
  label: string;
  children: ReactNode;
}

/**
 * every table goes inside this. the wrapper scrolls on both axes, the page never does.
 * it is focusable so keyboard users can scroll it with the arrow keys.
 */
export function TableWrapper({ label, children }: TableWrapperProps) {
  return (
    <div className="table_wrapper" role="region" aria-label={label} tabIndex={0}>
      {children}
    </div>
  );
}
