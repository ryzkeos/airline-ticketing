import { Link } from "react-router-dom";
import { EmptyState } from "../components/common/state_blocks";

export function NotFoundPage() {
  return (
    <EmptyState
      icon="info"
      title="Page Not Found"
      description="The Page You Asked for Does Not Exist."
      action={
        <Link to="/" className="btn btn_primary">
          Go Home
        </Link>
      }
    />
  );
}
