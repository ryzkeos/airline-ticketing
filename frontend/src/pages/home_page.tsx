import { Link } from "react-router-dom";
import { use_auth } from "../state/auth_context";
import { LandingPage } from "./landing_page";

export function HomePage() {
  const { user } = use_auth();
  if (!user) return <LandingPage />;
  return (
    <div className="stack">
      <h1>Airline Ticketing</h1>
      <p>Search Flights, Pick Your Seats on a Seat Map, and Keep Your Tickets in One Place.</p>
      <div className="card">
        <h2>{`Hello, ${user.first_name}`}</h2>
        <p>Search for a Flight and Pick Your Seats.</p>
        <div className="row_actions">
          <Link to="/search" className="btn btn_primary">
            Search Flights
          </Link>
          <Link to="/profile" className="btn btn_secondary">
            Open Profile
          </Link>
        </div>
      </div>
    </div>
  );
}
