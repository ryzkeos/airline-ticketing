import type { ReactNode } from "react";
import { Icon, type IconName } from "./icon";

type BannerKind = "info" | "warning" | "danger" | "success";

const ICONS: Record<BannerKind, IconName> = {
  info: "info",
  warning: "alert",
  danger: "alert",
  success: "check_circle",
};

interface BannerProps {
  kind: BannerKind;
  children: ReactNode;
}

/** an inline message. the icon and the text carry the meaning, the color only supports them. */
export function Banner({ kind, children }: BannerProps) {
  return (
    <div className={`banner banner_${kind}`} role={kind === "danger" ? "alert" : "status"}>
      <Icon name={ICONS[kind]} />
      <p>{children}</p>
    </div>
  );
}
