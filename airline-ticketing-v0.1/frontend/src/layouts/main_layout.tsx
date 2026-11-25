import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { Button } from "../components/common/button";
import { Icon } from "../components/common/icon";
import { ThemeToggle } from "../components/common/theme_toggle";
import { use_toast } from "../components/common/toast_provider";
import { use_auth } from "../state/auth_context";
import { full_name } from "../shared/utils/format_utils";

export function MainLayout() {
  const { user, logout } = use_auth();
  const toast = use_toast();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  // visitors who are not logged in get the full screen landing page
  const landing = !user && (pathname === "/" || pathname === "/login" || pathname === "/signup");

  const on_logout = async () => {
    try {
      await logout();
      toast.show("You Are Logged Out", "info");
    } catch {
      toast.show("Could Not Reach the Server, but You Are Logged Out on This Device", "error");
    }
    navigate("/");
  };

  return (
    <>
      <a href="#main" className="skip_link">
        Skip to Content
      </a>
      {landing ? null : (
      <header className="app_header">
        <div className="app_header_inner">
          <Link to="/" className="brand_link">
            <Icon name="plane" size={24} />
            <span>Airline Ticketing</span>
          </Link>
          <nav className="app_nav" aria-label="Main">
            <NavLink to="/" end>
              Home
            </NavLink>
            {user ? <NavLink to="/search">Search Flights</NavLink> : null}
            {user ? <NavLink to="/bookings">My Bookings</NavLink> : null}
            {user ? <NavLink to="/notifications">Notifications</NavLink> : null}
            {user ? <NavLink to="/profile">Profile</NavLink> : null}
            {user?.role === "admin" ? <NavLink to="/admin">Admin</NavLink> : null}
          </nav>
          <div className="app_header_actions">
            <ThemeToggle />
            {user ? (
              <>
                <span className="user_chip" title={user.email}>
                  {full_name(user)}
                </span>
                {user.role === "admin" ? <span className="role_badge">Admin</span> : null}
                <Button variant="secondary" onClick={on_logout}>
                  Log Out
                </Button>
              </>
            ) : (
              <>
                <Link to="/login" className="btn btn_secondary">
                  Log In
                </Link>
                <Link to="/signup" className="btn btn_primary">
                  Sign Up
                </Link>
              </>
            )}
          </div>
        </div>
      </header>
      )}
      <main id="main" className={`page${landing ? " page_full" : ""}`} tabIndex={-1}>
        <Outlet />
      </main>
    </>
  );
}
