import type { ReactNode } from "react";

/** the title block that the login and sign up dialogs share. */
export function AuthSubtext({ children }: { children: ReactNode }) {
  return <p className="auth_subtext">{children}</p>;
}
