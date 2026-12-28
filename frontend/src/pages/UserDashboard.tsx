import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, errorMessage } from "../api";
import { useAuth } from "../auth";
import { roleLabel } from "../constants";
import type { DashboardData } from "../types";
import { ErrorBanner, FullPageLoader, InspectionRow } from "../ui";

function greeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

export default function UserDashboard() {
  const { user } = useAuth();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await api.dashboard();
      setData(response.dashboard);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) {
    return (
      <div className="dashboard">
        <FullPageLoader label="Loading your workspace…" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="dashboard">
        <ErrorBanner
          message={`${error || "Could not load your dashboard."} Use Try Again or sign in again if the problem continues.`}
        />
        <button type="button" className="btn btn-secondary" onClick={() => void load()}>
          Try Again
        </button>
      </div>
    );
  }

  const firstName = user?.name?.trim().split(/\s+/)[0] || "there";
  const isVerifier = user?.role === "verifier";
  const mine = data.mine;
  const summary = [
    { label: "Open drafts", value: mine.draft, accent: false },
    { label: "Returned to me", value: mine.returned, accent: mine.returned > 0 },
    { label: "Waiting for review", value: mine.submitted, accent: false },
    { label: "Verified", value: mine.verified, accent: false },
  ];

  return (
    <div className="dashboard">
      <header className="page-head">
        <div>
          <p className="eyebrow">{roleLabel(user?.role ?? "staff")} workspace</p>
          <h1>
            {greeting()}, {firstName}.
          </h1>
          <p className="page-sub">Main Data Center daily inspection checklist.</p>
        </div>
        <div className="page-head-actions">
          <Link to="/inspections?mine=true" className="btn btn-secondary">
            My Records
          </Link>
          <Link to="/inspections/new" className="btn btn-primary">
            New Inspection
          </Link>
        </div>
      </header>

      {mine.returned > 0 && (
        <div className="dash-alert" role="status">
          <div>
            <strong>
              {mine.returned} {mine.returned === 1 ? "record needs" : "records need"} correction.
            </strong>{" "}
            Your verifier returned it with a comment.
          </div>
          <Link to="/inspections?mine=true&status=returned" className="btn btn-small btn-on-light">
            Open Returned
          </Link>
        </div>
      )}

      <section className="card summary-card" aria-label="Inspection summary">
        {summary.map((item) => (
          <div className={`summary-item${item.accent ? " is-accent" : ""}`} key={item.label}>
            <span className="summary-label">{item.label}</span>
            <strong className="summary-value">{item.value}</strong>
          </div>
        ))}
      </section>

      {isVerifier && data.reviewCount > 0 && (
        <section className="card dash-panel">
          <div className="panel-head">
            <h2>Awaiting review</h2>
            <Link to="/inspections?status=submitted" className="panel-link">
              Review queue ({data.reviewCount})
            </Link>
          </div>
          <div className="dash-list">
            {data.reviewQueue.map((item) => (
              <InspectionRow key={item.id} item={item} showStaff />
            ))}
          </div>
        </section>
      )}

      <section className="card dash-panel">
        <div className="panel-head">
          <h2>Recent inspections</h2>
          <Link to="/inspections?mine=true" className="panel-link">
            View all
          </Link>
        </div>
        {data.myRecent.length === 0 ? (
          <div className="dash-empty">
            <h3>No inspections yet.</h3>
            <p>Start the daily checklist for the Main Data Center.</p>
            <Link to="/inspections/new" className="btn btn-primary">
              New Inspection
            </Link>
          </div>
        ) : (
          <div className="dash-list">
            {data.myRecent.map((item) => (
              <InspectionRow key={item.id} item={item} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
