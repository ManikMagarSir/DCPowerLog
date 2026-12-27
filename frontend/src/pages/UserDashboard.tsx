import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, errorMessage } from "../api";
import { useAuth } from "../auth";
import type { DashboardData } from "../types";
import { ErrorBanner, FullPageLoader, InspectionRow, StatCard } from "../ui";

function greeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

const ROLE_LABEL: Record<string, string> = {
  staff: "Staff workspace",
  verifier: "Verifier workspace",
};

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
        <ErrorBanner message={error || "Could not load your dashboard."} />
        <button type="button" className="btn btn-secondary" onClick={() => void load()}>
          Try again
        </button>
      </div>
    );
  }

  const firstName = user?.name?.trim().split(/\s+/)[0] || "there";
  const isVerifier = user?.role === "verifier";
  const mine = data.mine;

  return (
    <div className="dashboard user-dashboard">
      <header className="dash-hero user-hero">
        <div className="dash-hero-copy">
          <p className="eyebrow">{ROLE_LABEL[user?.role ?? "staff"] ?? "Staff workspace"}</p>
          <h1>
            {greeting()}, {firstName}.
          </h1>
          <p className="dash-hero-text">
            Keep the Main Data Center log current for your shift. Start a new check, finish a draft, or
            follow up on a returned record.
          </p>
        </div>
        <div className="dash-hero-actions">
          <Link to="/inspections/new" className="btn btn-primary btn-lg">
            <span aria-hidden="true">+</span> Start inspection
          </Link>
          <Link to="/inspections?mine=true" className="btn btn-secondary btn-lg">
            My records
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
            Open returned
          </Link>
        </div>
      )}

      <div className="stat-grid">
        <StatCard marker="01" label="Open drafts" value={mine.draft} hint="Saved but not submitted" />
        <StatCard
          marker="02"
          label="Returned to me"
          value={mine.returned}
          hint={mine.returned > 0 ? "Needs your correction" : "Nothing to fix"}
          tone={mine.returned > 0 ? "accent" : "default"}
        />
        <StatCard marker="03" label="Waiting for review" value={mine.submitted} hint="Submitted for sign-off" />
        <StatCard marker="04" label="Verified" value={mine.verified} hint="Signed off by a verifier" tone="dark" />
      </div>

      <div className="dash-grid">
        <section className="card dash-panel">
          <div className="panel-head">
            <div>
              <p className="eyebrow">Your activity</p>
              <h2>My recent records</h2>
            </div>
            <Link to="/inspections?mine=true" className="panel-link">
              View all mine →
            </Link>
          </div>
          {data.myRecent.length === 0 ? (
            <div className="dash-empty">
              <h3>No inspections on your account yet.</h3>
              <p>Start a new daily checklist for the Main Data Center.</p>
              <Link to="/inspections/new" className="btn btn-primary">
                Start inspection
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

        <aside className="dash-side">
          {isVerifier && (
            <section className="card dash-panel review-queue-panel">
              <div className="panel-head">
                <div>
                  <p className="eyebrow">Sign-off</p>
                  <h2>Awaiting your review</h2>
                </div>
                <span className="queue-count">{data.reviewCount}</span>
              </div>
              {data.reviewQueue.length === 0 ? (
                <p className="dash-muted">No submitted records are waiting for your review.</p>
              ) : (
                <div className="dash-list">
                  {data.reviewQueue.map((item) => (
                    <InspectionRow key={item.id} item={item} showStaff />
                  ))}
                </div>
              )}
              {data.reviewCount > 0 && (
                <Link to="/inspections?status=submitted" className="btn btn-secondary btn-block dash-panel-btn">
                  Open review queue
                </Link>
              )}
            </section>
          )}

          <section className="card dash-panel quick-panel">
            <div className="panel-head">
              <div>
                <p className="eyebrow">Shortcuts</p>
                <h2>Quick access</h2>
              </div>
            </div>
            <div className="quick-links">
              <Link to="/inspections/new" className="quick-link">
                <span className="quick-link-icon" aria-hidden="true">
                  +
                </span>
                <span>
                  <strong>New inspection</strong>
                  <small>Start today's REV. 05 checklist</small>
                </span>
              </Link>
              <Link to="/inspections?mine=true" className="quick-link">
                <span className="quick-link-icon" aria-hidden="true">
                  ▤
                </span>
                <span>
                  <strong>My records</strong>
                  <small>Drafts, returns, and sign-offs</small>
                </span>
              </Link>
              <Link to="/reference" className="quick-link">
                <span className="quick-link-icon" aria-hidden="true">
                  ?
                </span>
                <span>
                  <strong>Safety &amp; reference</strong>
                  <small>Rules, reading limits, and Level 1 fixes</small>
                </span>
              </Link>
            </div>
          </section>

          <section className="safety-reminder">
            <p className="eyebrow eyebrow-light">Before you switch</p>
            <p>
              Stop work and call the Electrical Head for any danger. Never reset a tripped breaker before
              you find the cause.
            </p>
          </section>
        </aside>
      </div>
    </div>
  );
}
