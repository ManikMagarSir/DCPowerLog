import { Link } from "react-router-dom";

export default function NotFoundPage() {
  return (
    <div className="card empty-state not-found">
      <div className="empty-icon" aria-hidden="true">
        404
      </div>
      <h1>Page Not Found</h1>
      <p>The page you asked for is not here.</p>
      <Link to="/" className="btn btn-primary">
        Back to Inspections
      </Link>
    </div>
  );
}
