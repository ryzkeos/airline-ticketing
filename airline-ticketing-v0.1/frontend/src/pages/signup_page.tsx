import { Navigate } from "react-router-dom";
import { use_auth } from "../state/auth_context";
import { LandingPage } from "./landing_page";

/** the sign up address shows the landing page with the sign up dialog already open. */
export function SignupPage() {
  const { user } = use_auth();
  if (user) return <Navigate to="/" replace />;
  return <LandingPage />;
}
