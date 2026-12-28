import { useCallback, useEffect, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { api, errorMessage } from "../api";
import { useAuth } from "../auth";
import { ROLES, STATUSES } from "../constants";
import type { DashboardData, InspectionStatus, Role, StatusCounts, UserCounts } from "../types";
import { ErrorBanner, FullPageLoader, InspectionRow, StatCard } from "../ui";

function percent(part: number, total: number): number {
  return total > 0 ? Math.round((part / total) * 100) : 0;
}

const STATUS_TONES: Record<InspectionStatus, string> = {
  draft: "is-draft",
  submitted: "is-submitted",
  verified: "is-verified",
  returned: "is-returned",
};

function StatusBreakdown({ counts }: { counts: StatusCounts }) {
  const rows = STATUSES.map((status) => ({
    label: status.label,
    value: counts[status.value],
    tone: STATUS_TONES[status.value],
  }));
  return (
    <div className="breakdown">
      {rows.map((row) => {
        const share = percent(row.value, counts.total);
        return (
          <div className="breakdown-row" key={row.label}>
            <div className="breakdown-top">
              <span>{row.label}</span>
              <strong>
                {row.value}
                <small> · {share}%</small>
              </strong>
            </div>
            <div className="breakdown-track">
              <span className={`breakdown-fill ${row.tone}`} style={{ width: `${share}%` }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

const TEAM_ROLE_META: Record<Role, { label: string; note: string }> = {
  staff: { label: "Staff", note: "Create and submit records" },
  verifier: { label: "Verifiers", note: "Check and sign off records" },
  admin: { label: "Admins", note: "Full access and role control" },
};

function TeamBreakdown({ users }: { users: UserCounts }) {
  const rows = ROLES.map((role) => ({
    label: TEAM_ROLE_META[role.value].label,
    note: TEAM_ROLE_META[role.value].note,
    value: users[role.value],
  }));
  return (
    <div className="team-list">
      {rows.map((row) => {
        const share = percent(row.value, users.total);
        return (
          <div className="team-row" key={row.label}>
            <div className="team-row-head">
              <div>
                <strong>{row.label}</strong>
                <small>{row.note}</small>
              </div>
              <span className="team-count">{row.value}</span>
            </div>
            <div className="team-track">
              <span className="team-fill" style={{ width: `${share}%` }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export default function AdminDashboard() {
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
    if (user?.role === "admin") {
      void load();
    }
  }, [load, user?.role]);

  if (user?.role !== "admin") {
    return <Navigate to="/" replace />;
  }

  if (loading) {
    return (
      <div className="dashboard">
        <FullPageLoader label="Loading admin overview…" />
      </div>
    );
  }

  if (error || !data || !data.admin) {
    return (
      <div className="dashboard">
        <ErrorBanner
          message={`${error || "Could not load the admin overview."} Use Try Again or sign in again if the problem continues.`}
        />
        <button type="button" className="btn btn-secondary" onClick={() => void load()}>
          Try Again
        </button>
      </div>
    );
  }

  const admin = data.admin;
  const records = admin.records;
  const users = admin.users;

  return (
    <div className="dashboard admin-dashboard">
      <header className="admin-hero">
        <div className="admin-hero-top">
          <span className="admin-pill">Admin control</span>
          <span className="admin-hero-meta">Main Data Center · REV. 05</span>
        </div>
        <div className="admin-hero-body">
          <div>
            <p className="eyebrow eyebrow-light">Operations overview</p>
            <h1>Control Room</h1>
            <p className="admin-hero-text">
              Watch site records, clear pending sign-offs, and manage team access from one place.
            </p>
          </div>
          <div className="admin-hero-actions">
            <Link to="/inspections?status=submitted" className="btn btn-on-dark btn-lg">
              Open Review Queue <span className="btn-count">{data.reviewCount}</span>
            </Link>
            <Link to="/admin/users" className="btn btn-on-dark-outline btn-lg">
              Manage Users
            </Link>
          </div>
        </div>
      </header>

      <div className="stat-grid">
        <StatCard marker="01" label="Total inspections" value={records.total} hint="All staff and all statuses" />
        <StatCard
          marker="02"
          label="Awaiting review"
          value={data.reviewCount}
          hint="Submitted by other staff"
          tone="accent"
        />
        <StatCard
          marker="03"
          label="Verified records"
          value={records.verified}
          hint={`${percent(records.verified, records.total)}% of all records`}
          tone="dark"
        />
        <StatCard
          marker="04"
          label="Team members"
          value={users.total}
          hint={`${users.staff} staff · ${users.verifier} verifiers`}
        />
      </div>

      <div className="admin-grid">
        <section className="card dash-panel">
          <div className="panel-head">
            <div>
              <p className="eyebrow">Record health</p>
              <h2>Status Overview</h2>
            </div>
            <span className="panel-count">{records.total} total</span>
          </div>
          <StatusBreakdown counts={records} />
        </section>

        <section className="card dash-panel">
          <div className="panel-head">
            <div>
              <p className="eyebrow">People</p>
              <h2>Team Snapshot</h2>
            </div>
            <Link to="/admin/users" className="panel-link">
              Manage Accounts →
            </Link>
          </div>
          <TeamBreakdown users={users} />
        </section>
      </div>

      <div className="dash-grid">
        <section className="card dash-panel">
          <div className="panel-head">
            <div>
              <p className="eyebrow">Sign-off queue</p>
              <h2>Awaiting Review</h2>
            </div>
            <Link to="/inspections?status=submitted" className="panel-link">
              View All {data.reviewCount} →
            </Link>
          </div>
          {data.reviewQueue.length === 0 ? (
            <div className="dash-empty dash-empty-compact">
              <h3>No Records Are Waiting for Review.</h3>
              <p>Submitted records from other staff will appear here.</p>
            </div>
          ) : (
            <div className="dash-list">
              {data.reviewQueue.map((item) => (
                <InspectionRow key={item.id} item={item} showStaff />
              ))}
            </div>
          )}
        </section>

        <section className="card dash-panel">
          <div className="panel-head">
            <div>
              <p className="eyebrow">Site activity</p>
              <h2>Recently Updated</h2>
            </div>
            <Link to="/inspections" className="panel-link">
              All Inspections →
            </Link>
          </div>
          {admin.recent.length === 0 ? (
            <div className="dash-empty dash-empty-compact">
              <h3>No Site Records Yet.</h3>
              <p>New inspections from the team will appear here.</p>
            </div>
          ) : (
            <div className="dash-list">
              {admin.recent.map((item) => (
                <InspectionRow key={item.id} item={item} showStaff />
              ))}
            </div>
          )}
        </section>
      </div>

      <div className="admin-strip">
        <div>
          <span className="admin-strip-label">Admin note</span>
          <p>
            You cannot verify or return your own inspection or change your own role. Keep at least one other active
            verifier or admin on the team.
          </p>
        </div>
        <Link to="/inspections/new" className="btn btn-secondary">
          New Inspection
        </Link>
      </div>
    </div>
  );
}
