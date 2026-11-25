import { useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { LoginDialog } from "../components/auth/login_dialog";
import { Button } from "../components/common/button";
import { SkyBackground } from "../components/landing/sky_background";

/** the first screen for visitors who are not logged in. the login dialog opens over it. */
export function LandingPage() {
  const navigate = useNavigate();
  const at_login_path = useLocation().pathname === "/login";
  const [login_open, set_login_open] = useState(at_login_path);

  const close_login = () => {
    set_login_open(false);
    if (at_login_path) navigate("/", { replace: true });
  };

  return (
    <section className="landing" aria-labelledby="landing_title">
      <SkyBackground />
      <div className="landing_content">
        <h1 id="landing_title">Airline Ticketing</h1>
        <p>Search Flights, Pick Your Seats on a Seat Map, and Keep Your Tickets in One Place.</p>
        <Button onClick={() => set_login_open(true)}>Get Started</Button>
      </div>
      {login_open ? <LoginDialog onClose={close_login} /> : null}
    </section>
  );
}
