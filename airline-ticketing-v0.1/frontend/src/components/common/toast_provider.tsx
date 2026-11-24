import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Icon, type IconName } from "./icon";

type ToastKind = "success" | "error" | "info";

interface ToastItem {
  id: number;
  kind: ToastKind;
  message: string;
}

interface ToastApi {
  show: (message: string, kind?: ToastKind) => void;
}

const ToastContext = createContext<ToastApi | null>(null);

const ICONS: Record<ToastKind, IconName> = {
  success: "check_circle",
  error: "alert",
  info: "info",
};

const DURATION_MS: Record<ToastKind, number> = { success: 5000, info: 5000, error: 8000 };

/** custom toasts. the app never uses window.alert or any other native dialog. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, set_toasts] = useState<ToastItem[]>([]);
  const next_id = useRef(1);
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>());

  const dismiss = useCallback((id: number) => {
    const timer = timers.current.get(id);
    if (timer) clearTimeout(timer);
    timers.current.delete(id);
    set_toasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const show = useCallback(
    (message: string, kind: ToastKind = "info") => {
      const id = next_id.current;
      next_id.current += 1;
      set_toasts((current) => [...current.slice(-3), { id, kind, message }]);
      timers.current.set(id, setTimeout(() => dismiss(id), DURATION_MS[kind]));
    },
    [dismiss],
  );

  useEffect(() => {
    const active = timers.current;
    return () => {
      for (const timer of active.values()) clearTimeout(timer);
      active.clear();
    };
  }, []);

  const api = useMemo(() => ({ show }), [show]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className="toast_region" role="region" aria-label="Notifications">
        {toasts.map((toast) => (
          <div key={toast.id} className={`toast toast_${toast.kind}`} role={toast.kind === "error" ? "alert" : "status"}>
            <Icon name={ICONS[toast.kind]} className="toast_icon" />
            <span className="toast_message">{toast.message}</span>
            <button type="button" className="btn btn_ghost btn_icon" aria-label="Dismiss Notification" onClick={() => dismiss(toast.id)}>
              <Icon name="x" size={18} />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function use_toast(): ToastApi {
  const api = useContext(ToastContext);
  if (!api) throw new Error("use_toast must be used inside ToastProvider");
  return api;
}
