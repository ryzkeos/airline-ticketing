import type { ReactNode } from "react";
import { Button } from "./button";
import { Icon, type IconName } from "./icon";

interface EmptyStateProps {
  title: string;
  description?: string;
  icon?: IconName;
  action?: ReactNode;
}

/** nothing to show, and the request finished. never shown while data is still loading. */
export function EmptyState({ title, description, icon = "inbox", action }: EmptyStateProps) {
  return (
    <section className="state_block">
      <Icon name={icon} size={32} className="state_icon" />
      <h2>{title}</h2>
      {description ? <p>{description}</p> : null}
      {action}
    </section>
  );
}

interface ErrorStateProps {
  title?: string;
  message: string;
  /** when given, a retry button is shown */
  on_retry?: () => void;
}

export function ErrorState({ title = "Could Not Load This", message, on_retry }: ErrorStateProps) {
  return (
    <section className="state_block state_error" role="alert">
      <Icon name="alert" size={32} className="state_icon" />
      <h2>{title}</h2>
      <p>{message}</p>
      {on_retry ? (
        <Button variant="secondary" onClick={on_retry}>
          Try Again
        </Button>
      ) : null}
    </section>
  );
}
