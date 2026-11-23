import { Link } from "react-router-dom";
import { use_auth } from "../state/auth_context";

export function HomePage() {
  const { user } = use_auth();
  return (
    <div className="stack">
      <h1>airline-ticketing</h1>
      <p>search flights, pick your seats on a seat map, and keep your tickets in one place.</p>
      <div className="card">
        <h2>{user ? `hello, ${user.first_name}` : "get started"}</h2>
        <p>{user ? "search for a flight and pick your seats." : "log in to search for flights and pick your seats."}</p>
        <div className="row_actions">
          {user ? (
            <>
              <Link to="/search" className="btn btn_primary">
                search flights
              </Link>
              <Link to="/profile" className="btn btn_secondary">
                open profile
              </Link>
            </>
          ) : (
            <>
              <Link to="/signup" className="btn btn_primary">
                create an account
              </Link>
              <Link to="/login" className="btn btn_secondary">
                log in
              </Link>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
