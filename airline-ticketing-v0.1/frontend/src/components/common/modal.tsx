import { useEffect, useId, useRef, type KeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

interface ModalProps {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  /** a wider dialog for big forms */
  wide?: boolean;
  /** blur the page behind the dialog */
  blur?: boolean;
  /** center the title and the texts in the dialog. form fields stay left aligned. */
  centered?: boolean;
}

/**
 * a dialog that traps focus, blocks the page behind it, closes on escape,
 * and gives focus back to what opened it. put data-autofocus on the control that
 * should get focus first, otherwise the first focusable control gets it.
 */
// how many dialogs are open. the page behind is locked while at least one is open,
// so closing a dialog on top of another one keeps the page locked.
let open_dialogs = 0;

export function Modal({ open, title, onClose, children, footer, wide = false, blur = false, centered = false }: ModalProps) {
  const dialog_ref = useRef<HTMLDivElement>(null);
  const title_id = useId();

  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement as HTMLElement | null;
    const root = document.getElementById("root");
    const previous_overflow = document.body.style.overflow;
    if (open_dialogs === 0) {
      root?.setAttribute("inert", "");
      document.body.style.overflow = "hidden";
    }
    open_dialogs += 1;

    const dialog = dialog_ref.current;
    const target = dialog?.querySelector<HTMLElement>("[data-autofocus]") ?? dialog?.querySelector<HTMLElement>(FOCUSABLE) ?? dialog;
    target?.focus();

    return () => {
      open_dialogs -= 1;
      if (open_dialogs === 0) {
        root?.removeAttribute("inert");
        document.body.style.overflow = previous_overflow;
      }
      opener?.focus?.();
    };
  }, [open]);

  if (!open) return null;

  const on_key_down = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      event.stopPropagation();
      onClose();
      return;
    }
    if (event.key !== "Tab") return;
    const items = Array.from(dialog_ref.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []);
    const first = items[0];
    const last = items[items.length - 1];
    if (!first || !last) {
      event.preventDefault();
      return;
    }
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  return createPortal(
    <div
      className={`modal_backdrop${blur ? " modal_backdrop_blur" : ""}`}
      onKeyDown={on_key_down}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div ref={dialog_ref} className={`modal_dialog${wide ? " modal_dialog_wide" : ""}${centered ? " modal_dialog_centered" : ""}`} role="dialog" aria-modal="true" aria-labelledby={title_id} tabIndex={-1}>
        <h2 id={title_id}>{title}</h2>
        {children}
        {footer ? <div className="modal_footer">{footer}</div> : null}
      </div>
    </div>,
    document.body,
  );
}
