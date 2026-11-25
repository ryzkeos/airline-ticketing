import { Navigate, useLocation } from "react-router-dom";
import { safe_path } from "../routes/require_auth";
import { use_auth } from "../state/auth_context";
import { LandingPage } from "./landing_page";

/** the login address shows the landing page with the login dialog already open. */
export function LoginPage() {
  const { user } = use_auth();
  const location = useLocation();
  const from = safe_path((location.state as { from?: unknown } | null)?.from);
  if (user) return <Navigate to={from} replace />;
  return <LandingPage />;
}
