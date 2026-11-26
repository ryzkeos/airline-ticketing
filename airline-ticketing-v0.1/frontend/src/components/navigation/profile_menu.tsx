import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Link } from "react-router-dom";
import { Icon } from "../common/icon";
import type { User } from "../../types/api_types";
import { full_name } from "../../shared/utils/format_utils";

interface ProfileMenuProps {
  user: User;
  on_logout: () => void;
}

const initials = (user: User) => `${user.first_name.charAt(0)}${user.last_name.charAt(0)}`.toUpperCase();

/** the profile div in the header: avatar, name and a chevron. it opens a floating menu below. */
export function ProfileMenu({ user, on_logout }: ProfileMenuProps) {
  const [open, set_open] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  // close on a click or focus outside, and on escape
  useEffect(() => {
    if (!open) return;
    const away = (event: Event) => {
      if (root.current && !root.current.contains(event.target as Node)) set_open(false);
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("focusin", away);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("focusin", away);
    };
  }, [open]);

  // opening moves focus to the first item
  useEffect(() => {
    if (open) root.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
  }, [open]);

  const close = (restore_focus: boolean) => {
    set_open(false);
    if (restore_focus) trigger.current?.focus();
  };

  const on_key = (event: KeyboardEvent) => {
    if (!open) return;
    if (event.key === "Escape") {
      event.preventDefault();
      close(true);
      return;
    }
    const items = Array.from(root.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);
    const index = items.indexOf(document.activeElement as HTMLElement);
    if (event.key === "ArrowDown") {
      event.preventDefault();
      items[(index + 1) % items.length]?.focus();
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      items[(index - 1 + items.length) % items.length]?.focus();
    } else if (event.key === "Home") {
      event.preventDefault();
      items[0]?.focus();
    } else if (event.key === "End") {
      event.preventDefault();
      items[items.length - 1]?.focus();
    } else if (event.key === "Tab") {
      set_open(false);
    }
  };

  return (
    <div className="profile_menu" ref={root} onKeyDown={on_key}>
      <button
        type="button"
        ref={trigger}
        className="profile_trigger"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls="profile_menu_list"
        title={user.email}
        aria-label={full_name(user)}
        onClick={() => set_open((current) => !current)}
      >
        <span className="avatar" aria-hidden="true">
          {initials(user)}
        </span>
        <span className="profile_name">{full_name(user)}</span>
        <Icon name="chevron_down" size={16} className={open ? "chevron_open" : undefined} />
      </button>
      {open ? (
        <div className="profile_dropdown" id="profile_menu_list" role="menu" aria-label="Account">
          <Link to="/" role="menuitem" onClick={() => close(false)}>
            Home
          </Link>
          <Link to="/profile" role="menuitem" onClick={() => close(false)}>
            Profile
          </Link>
          {user.role === "admin" ? (
            <Link to="/admin" role="menuitem" onClick={() => close(false)}>
              Admin
            </Link>
          ) : null}
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              close(false);
              on_logout();
            }}
          >
            Log Out
          </button>
        </div>
      ) : null}
    </div>
  );
}
