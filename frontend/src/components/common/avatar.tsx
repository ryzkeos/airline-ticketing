import { useEffect, useState } from "react";
import { API_BASE } from "../../config/api_config";
import type { User } from "../../types/api_types";

/** the profile picture in a circle, or the initials when there is no picture or it cannot load. */
export function Avatar({ user, large = false }: { user: Pick<User, "first_name" | "last_name" | "avatar_version">; large?: boolean }) {
  const [failed, set_failed] = useState(false);
  // a new picture gets a new chance to load
  useEffect(() => set_failed(false), [user.avatar_version]);
  const initials = `${user.first_name.charAt(0)}${user.last_name.charAt(0)}`.toUpperCase();
  const show_picture = Boolean(user.avatar_version) && !failed;
  return (
    <span className={large ? "avatar avatar_large" : "avatar"} aria-hidden="true">
      {show_picture ? (
        <img src={`${API_BASE}/auth/avatar?v=${encodeURIComponent(user.avatar_version ?? "")}`} alt="" onError={() => set_failed(true)} />
      ) : (
        initials
      )}
    </span>
  );
}
