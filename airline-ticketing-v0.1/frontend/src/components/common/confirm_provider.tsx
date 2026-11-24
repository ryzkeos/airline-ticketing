import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import { Button } from "./button";
import { Modal } from "./modal";

export interface ConfirmOptions {
  title: string;
  message: string;
  confirm_label?: string;
  cancel_label?: string;
  /** use for actions that cannot be undone, such as a cancellation */
  danger?: boolean;
}

type Confirm = (options: ConfirmOptions) => Promise<boolean>;

const ConfirmContext = createContext<Confirm | null>(null);

interface Pending {
  options: ConfirmOptions;
  resolve: (answer: boolean) => void;
}

/** a custom replacement for window.confirm. `await confirm({...})` gives true or false. */
export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [pending, set_pending] = useState<Pending | null>(null);

  const confirm = useCallback<Confirm>(
    (options) =>
      new Promise<boolean>((resolve) => {
        set_pending({ options, resolve });
      }),
    [],
  );

  const answer = (value: boolean) => {
    pending?.resolve(value);
    set_pending(null);
  };

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      <Modal
        open={pending !== null}
        title={pending?.options.title ?? ""}
        onClose={() => answer(false)}
        footer={
          <>
            <Button variant="secondary" data-autofocus onClick={() => answer(false)}>
              {pending?.options.cancel_label ?? "Cancel"}
            </Button>
            <Button variant={pending?.options.danger ? "danger" : "primary"} onClick={() => answer(true)}>
              {pending?.options.confirm_label ?? "Confirm"}
            </Button>
          </>
        }
      >
        <p>{pending?.options.message}</p>
      </Modal>
    </ConfirmContext.Provider>
  );
}

export function use_confirm(): Confirm {
  const confirm = useContext(ConfirmContext);
  if (!confirm) throw new Error("use_confirm must be used inside ConfirmProvider");
  return confirm;
}
