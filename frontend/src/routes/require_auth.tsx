import { Navigate, Outlet, useLocation } from "react-router-dom";
import { SkeletonLines } from "../components/common/skeleton";
import { ErrorState } from "../components/common/state_blocks";
import { use_auth } from "../state/auth_context";

/**
 * sends logged out visitors to the login page. this only decides what to draw.
 * the backend refuses every protected request without a valid session anyway.
 */
export function RequireAuth() {
  const { status, user, error, reload } = use_auth();
  const location = useLocation();

  if (status === "loading") return <SkeletonLines lines={4} label="Checking Your Session" />;
  if (status === "error") {
    return <ErrorState title="Could Not Check Your Session" message={error?.message ?? "The Server Is Not Reachable."} on_retry={reload} />;
  }
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return <Outlet />;
}

/** only allow paths inside this app, so a crafted link cannot send people elsewhere. */
export function safe_path(value: unknown): string {
  if (typeof value === "string" && value.startsWith("/") && !value.startsWith("//")) return value;
  return "/";
}
