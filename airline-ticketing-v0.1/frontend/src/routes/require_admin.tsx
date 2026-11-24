import { Outlet } from "react-router-dom";
import { Link } from "react-router-dom";
import { EmptyState } from "../components/common/state_blocks";
import { use_auth } from "../state/auth_context";

/**
 * hides the admin screens from people who are not admins. this only decides what to draw.
 * every admin api route checks the role on the server, so a normal user who reaches
 * this screen some other way still gets nothing.
 * it expects to sit inside RequireAuth.
 */
export function RequireAdmin() {
  const { user } = use_auth();
  if (user?.role !== "admin") {
    return (
      <EmptyState
        icon="alert"
        title="Admins Only"
        description="You Do Not Have Access to This Page."
        action={
          <Link to="/" className="btn btn_secondary">
            Go Home
          </Link>
        }
      />
    );
  }
  return <Outlet />;
}
