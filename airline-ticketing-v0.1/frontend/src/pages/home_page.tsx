import { use_auth } from "../state/auth_context";
import { FlightListPage } from "./flight_list_page";
import { LandingPage } from "./landing_page";

/** visitors see the landing page, logged in users see the list of flights. */
export function HomePage() {
  const { user } = use_auth();
  return user ? <FlightListPage /> : <LandingPage />;
}
