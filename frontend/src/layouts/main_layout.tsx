import { Link, NavLink, Outlet, useNavigate } from "react-router-dom";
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

  const on_logout = async () => {
    try {
      await logout();
      toast.show("you are logged out", "info");
    } catch {
      toast.show("could not reach the server, but you are logged out on this device", "error");
    }
    navigate("/");
  };

  return (
    <>
      <a href="#main" className="skip_link">
        skip to content
      </a>
      <header className="app_header">
        <div className="app_header_inner">
          <Link to="/" className="brand_link">
            <Icon name="plane" size={24} />
            <span>airline-ticketing</span>
          </Link>
          <nav className="app_nav" aria-label="main">
            <NavLink to="/" end>
              home
            </NavLink>
            {user ? <NavLink to="/search">search flights</NavLink> : null}
            {user ? <NavLink to="/bookings">my bookings</NavLink> : null}
            {user ? <NavLink to="/notifications">notifications</NavLink> : null}
            {user ? <NavLink to="/profile">profile</NavLink> : null}
            {user?.role === "admin" ? <NavLink to="/admin">admin</NavLink> : null}
          </nav>
          <div className="app_header_actions">
            <ThemeToggle />
            {user ? (
              <>
                <span className="user_chip" title={user.email}>
                  {full_name(user)}
                </span>
                {user.role === "admin" ? <span className="role_badge">admin</span> : null}
                <Button variant="secondary" onClick={on_logout}>
                  log out
                </Button>
              </>
            ) : (
              <>
                <Link to="/login" className="btn btn_secondary">
                  log in
                </Link>
                <Link to="/signup" className="btn btn_primary">
                  sign up
                </Link>
              </>
            )}
          </div>
        </div>
      </header>
      <main id="main" className="page" tabIndex={-1}>
        <Outlet />
      </main>
      <footer className="app_footer">airline-ticketing v0.1, a local school project. payments are simulated.</footer>
    </>
  );
}
