import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { Icon } from "../components/common/icon";
import { ProfileMenu } from "../components/navigation/profile_menu";
import { ThemeToggle } from "../components/common/theme_toggle";
import { use_toast } from "../components/common/toast_provider";
import { use_auth } from "../state/auth_context";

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
            <span className="brand_text">Airline Ticketing</span>
          </Link>
          <span className="app_nav" />
          <div className="app_header_actions">
            {user ? (
              <>
                <NavLink to="/bookings" className="icon_btn" aria-label="My Bookings" title="My Bookings">
                  <Icon name="ticket" size={20} />
                </NavLink>
                <NavLink to="/notifications" className="icon_btn" aria-label="Notifications" title="Notifications">
                  <Icon name="bell" size={20} />
                </NavLink>
              </>
            ) : null}
            <ThemeToggle />
            {user ? (
              <ProfileMenu user={user} on_logout={on_logout} />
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
