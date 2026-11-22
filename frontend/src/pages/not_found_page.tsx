import { Link } from "react-router-dom";
import { EmptyState } from "../components/common/state_blocks";

export function NotFoundPage() {
  return (
    <EmptyState
      icon="info"
      title="page not found"
      description="the page you asked for does not exist."
      action={
        <Link to="/" className="btn btn_primary">
          go home
        </Link>
      }
    />
  );
}
