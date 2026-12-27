import { Link } from "react-router-dom";

export default function NotFoundPage() {
  return (
    <div className="card empty-state not-found">
      <div className="empty-icon" aria-hidden="true">
        404
      </div>
      <h2>Page not found</h2>
      <p>The page you asked for is not here.</p>
      <Link to="/" className="btn btn-primary">
        Back to inspections
      </Link>
    </div>
  );
}
