import { Link } from "react-router-dom";
import { use_auth } from "../state/auth_context";

export function HomePage() {
  const { user } = use_auth();
  return (
    <div className="stack">
      <h1>Airline-Ticketing</h1>
      <p>Search Flights, Pick Your Seats on a Seat Map, and Keep Your Tickets in One Place.</p>
      <div className="card">
        <h2>{user ? `Hello, ${user.first_name}` : "Get Started"}</h2>
        <p>{user ? "Search for a Flight and Pick Your Seats." : "Log in to Search for Flights and Pick Your Seats."}</p>
        <div className="row_actions">
          {user ? (
            <>
              <Link to="/search" className="btn btn_primary">
                Search Flights
              </Link>
              <Link to="/profile" className="btn btn_secondary">
                Open Profile
              </Link>
            </>
          ) : (
            <>
              <Link to="/signup" className="btn btn_primary">
                Create an Account
              </Link>
              <Link to="/login" className="btn btn_secondary">
                Log In
              </Link>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
