import { useEffect, useState } from "react";
import { Navigate } from "react-router-dom";
import { api, errorMessage } from "../api";
import { useAuth } from "../auth";
import type { Role, User } from "../types";
import { ErrorBanner, FullPageLoader, formatDateTime } from "../ui";

const ROLE_HELP: Record<Role, string> = {
  staff: "Staff — creates and submits own inspections",
  verifier: "Verifier — can verify or return submitted inspections",
  admin: "Admin — verifier access and user role management",
};

export default function AdminUsersPage() {
  const { user } = useAuth();
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busyId, setBusyId] = useState("");

  useEffect(() => {
    let cancelled = false;
    api
      .listUsers()
      .then((response) => {
        if (!cancelled) setUsers(response.users);
      })
      .catch((err) => {
        if (!cancelled) setError(errorMessage(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (user?.role !== "admin") {
    return <Navigate to="/" replace />;
  }

  async function handleRoleChange(target: User, role: Role) {
    setBusyId(target.id);
    setError("");
    setMessage("");
    try {
      const response = await api.updateUserRole(target.id, role);
      setUsers((current) => current.map((item) => (item.id === target.id ? response.user : item)));
      setMessage(`${response.user.name} is now ${role === "admin" ? "an Admin" : role === "verifier" ? "a Verifier" : "Staff"}.`);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusyId("");
    }
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <p className="eyebrow">Administration</p>
          <h1>Users &amp; roles</h1>
          <p className="page-sub">
            Staff accounts are created on first sign-in with an official email. Assign the Verifier role to
            people who check and sign off records.
          </p>
        </div>
      </div>

      <div className="banner banner-info">
        <div>
          <strong>Roles:</strong> {ROLE_HELP.verifier}. {ROLE_HELP.admin}. Set <code>ADMIN_EMAILS</code> in
          the server settings to make the first admin. A verifier cannot verify their own inspection.
        </div>
      </div>

      {error && <ErrorBanner message={error} />}
      {message && (
        <div className="banner banner-success" role="status">
          {message}
        </div>
      )}

      <div className="card list-card">
        {loading ? (
          <FullPageLoader label="Loading users…" />
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Official email</th>
                  <th>Role</th>
                  <th>Last sign-in</th>
                </tr>
              </thead>
              <tbody>
                {users.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <div className="cell-main">{item.name}</div>
                      {item.id === user.id && <div className="cell-sub">This is you</div>}
                    </td>
                    <td>{item.email}</td>
                    <td>
                      <select
                        className="input input-sm role-select"
                        value={item.role}
                        disabled={item.id === user.id || busyId === item.id}
                        aria-label={`Role for ${item.name}`}
                        onChange={(event) => void handleRoleChange(item, event.target.value as Role)}
                      >
                        <option value="staff">Staff</option>
                        <option value="verifier">Verifier</option>
                        <option value="admin">Admin</option>
                      </select>
                    </td>
                    <td className="cell-nowrap">{formatDateTime(item.lastLoginAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
