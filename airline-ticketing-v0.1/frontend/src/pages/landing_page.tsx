import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { LoginDialog } from "../components/auth/login_dialog";
import { SignupDialog } from "../components/auth/signup_dialog";
import { Icon } from "../components/common/icon";
import { SkyBackground } from "../components/landing/sky_background";

type Dialog = "login" | "signup" | null;

const dialog_for_path = (pathname: string): Dialog => (pathname === "/login" ? "login" : pathname === "/signup" ? "signup" : null);

/**
 * the first screen for visitors who are not logged in. the login and sign up dialogs
 * open over it. the addresses /login and /signup open the same page with a dialog already open.
 */
export function LandingPage() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [dialog, set_dialog] = useState<Dialog>(dialog_for_path(pathname));

  const close_dialog = () => {
    set_dialog(null);
    if (pathname !== "/") navigate("/", { replace: true });
  };

  return (
    <section className="landing" aria-labelledby="landing_title">
      <SkyBackground />
      <div className="landing_content">
        <h1 id="landing_title">Airline Ticketing</h1>
        <p>Search Flights, Pick Your Seats on a Seat Map, and Keep Your Tickets in One Place.</p>
        <div className="landing_actions">
          <button type="button" className="btn btn_primary btn_hero" onClick={() => set_dialog("login")}>
            <span>Get Started</span>
            <Icon name="arrow_right" />
          </button>
          <Link to="/signup" className="btn btn_hero btn_hero_ghost">
            Create an Account
          </Link>
        </div>
      </div>
      {dialog === "login" ? <LoginDialog onClose={close_dialog} /> : null}
      {dialog === "signup" ? <SignupDialog onClose={close_dialog} /> : null}
    </section>
  );
}
