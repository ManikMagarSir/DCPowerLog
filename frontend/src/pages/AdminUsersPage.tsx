import { useEffect, useState, type FormEvent } from "react";
import { Link, Navigate } from "react-router-dom";
import { api, errorMessage } from "../api";
import { useAuth } from "../auth";
import type { Role, User } from "../types";
import { ErrorBanner, FullPageLoader, formatDateTime } from "../ui";

const ROLE_HELP: Record<Role, string> = {
  staff: "Staff — creates and submits own inspections",
  verifier: "Verifier — can verify or return submitted inspections",
  admin: "Admin — verifier access and user account management",
};

interface NewAccountForm {
  name: string;
  username: string;
  email: string;
  role: Role;
  password: string;
}

const EMPTY_FORM: NewAccountForm = {
  name: "",
  username: "",
  email: "",
  role: "staff",
  password: "",
};

export default function AdminUsersPage() {
  const { user } = useAuth();
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busyId, setBusyId] = useState("");

  const [form, setForm] = useState<NewAccountForm>(EMPTY_FORM);
  const [creating, setCreating] = useState(false);

  const [resetTarget, setResetTarget] = useState<User | null>(null);
  const [resetPassword, setResetPassword] = useState("");
  const [resetBusy, setResetBusy] = useState(false);
  const [resetError, setResetError] = useState("");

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

  async function handleCreate(event: FormEvent) {
    event.preventDefault();
    setCreating(true);
    setError("");
    setMessage("");
    try {
      const response = await api.createUser({
        name: form.name.trim(),
        username: form.username.trim().toLowerCase(),
        email: form.email.trim().toLowerCase(),
        role: form.role,
        password: form.password,
      });
      setUsers((current) =>
        [...current, response.user].sort((a, b) => a.username.localeCompare(b.username)),
      );
      setForm(EMPTY_FORM);
      setMessage(
        `${response.user.name} can now sign in with the username "${response.user.username}".`,
      );
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setCreating(false);
    }
  }

  function openReset(target: User) {
    setResetTarget(target);
    setResetPassword("");
    setResetError("");
  }

  function closeReset() {
    if (resetBusy) return;
    setResetTarget(null);
    setResetPassword("");
    setResetError("");
  }

  async function handleReset(event: FormEvent) {
    event.preventDefault();
    if (!resetTarget) return;
    setResetBusy(true);
    setResetError("");
    setError("");
    setMessage("");
    try {
      const response = await api.resetUserPassword(resetTarget.id, resetPassword);
      setUsers((current) =>
        current.map((item) => (item.id === response.user.id ? response.user : item)),
      );
      setMessage(`Password updated for ${response.user.name}.`);
      setResetTarget(null);
      setResetPassword("");
    } catch (err) {
      setResetError(errorMessage(err));
    } finally {
      setResetBusy(false);
    }
  }

  async function handleRoleChange(target: User, role: Role) {
    setBusyId(target.id);
    setError("");
    setMessage("");
    try {
      const response = await api.updateUserRole(target.id, role);
      setUsers((current) => current.map((item) => (item.id === target.id ? response.user : item)));
      setMessage(
        `${response.user.name} is now ${role === "admin" ? "an Admin" : role === "verifier" ? "a Verifier" : "Staff"}.`,
      );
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
          <Link to="/admin" className="back-link">
            ← Admin overview
          </Link>
          <p className="eyebrow">Administration</p>
          <h1>Users &amp; accounts</h1>
          <p className="page-sub">
            Create user accounts, assign roles, and set or reset passwords. Staff sign in with their
            username and password.
          </p>
        </div>
      </div>

      <div className="banner banner-info">
        <div>
          <strong>Roles:</strong> {ROLE_HELP.staff}. {ROLE_HELP.verifier}. {ROLE_HELP.admin}. Set{" "}
          <code>ADMIN_USERNAME</code> and <code>ADMIN_PASSWORD</code> in the server settings to create
          the first Admin. A verifier cannot verify their own inspection.
        </div>
      </div>

      {error && <ErrorBanner message={error} />}
      {message && (
        <div className="banner banner-success" role="status">
          {message}
        </div>
      )}

      <section className="card account-card">
        <div className="panel-head">
          <div>
            <p className="eyebrow">New account</p>
            <h2>Create user account</h2>
          </div>
        </div>
        <p className="account-intro">
          Enter the account details and a temporary password. Share the username and password with the
          user directly. You can reset the password here at any time.
        </p>
        <form className="account-form" onSubmit={handleCreate}>
          <div className="field">
            <label className="field-label" htmlFor="new-name">
              Full name
            </label>
            <input
              id="new-name"
              className="input"
              type="text"
              placeholder="e.g. Ram Bahadur Shrestha"
              autoComplete="off"
              value={form.name}
              onChange={(event) => setForm({ ...form, name: event.target.value })}
              required
            />
          </div>
          <div className="field">
            <label className="field-label" htmlFor="new-username">
              Username
            </label>
            <input
              id="new-username"
              className="input"
              type="text"
              placeholder="e.g. ram.shrestha"
              autoCapitalize="none"
              autoComplete="off"
              spellCheck={false}
              minLength={3}
              maxLength={32}
              value={form.username}
              onChange={(event) => setForm({ ...form, username: event.target.value })}
              required
            />
          </div>
          <div className="field">
            <label className="field-label" htmlFor="new-email">
              Official email
            </label>
            <input
              id="new-email"
              className="input"
              type="email"
              placeholder="name@timesglobal.com.np"
              autoComplete="off"
              value={form.email}
              onChange={(event) => setForm({ ...form, email: event.target.value })}
              required
            />
          </div>
          <div className="field">
            <label className="field-label" htmlFor="new-role">
              Role
            </label>
            <select
              id="new-role"
              className="input"
              value={form.role}
              onChange={(event) => setForm({ ...form, role: event.target.value as Role })}
            >
              <option value="staff">Staff</option>
              <option value="verifier">Verifier</option>
              <option value="admin">Admin</option>
            </select>
          </div>
          <div className="field">
            <label className="field-label" htmlFor="new-password">
              Password
            </label>
            <input
              id="new-password"
              className="input"
              type="password"
              placeholder="At least 8 characters"
              autoComplete="new-password"
              minLength={8}
              value={form.password}
              onChange={(event) => setForm({ ...form, password: event.target.value })}
              required
            />
          </div>
          <div className="account-form-actions">
            <button type="submit" className="btn btn-primary" disabled={creating}>
              {creating ? "Creating…" : "Create account"}
            </button>
          </div>
        </form>
        <p className="field-hint">
          Usernames are not case-sensitive. Use 3 to 32 letters, numbers, dots, underscores, or hyphens.
          Passwords need at least 8 characters.
        </p>
      </section>

      <div className="card list-card">
        {loading ? (
          <FullPageLoader label="Loading users…" />
        ) : (
          <div className="table-wrap">
            <table className="data-table users-table">
              <thead>
                <tr>
                  <th>Name / username</th>
                  <th>Official email</th>
                  <th>Role</th>
                  <th>Last sign-in</th>
                  <th>Password</th>
                </tr>
              </thead>
              <tbody>
                {users.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <div className="cell-main">{item.name}</div>
                      <div className="cell-sub">
                        {item.username ? `@${item.username}` : "No username"}
                        {item.id === user.id ? " · This is you" : ""}
                      </div>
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
                    <td className="cell-nowrap">
                      <button
                        type="button"
                        className="btn btn-small btn-secondary"
                        onClick={() => openReset(item)}
                      >
                        {item.id === user.id ? "Change password" : "Set password"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {resetTarget && (
        <div
          className="modal-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeReset();
          }}
        >
          <section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="reset-title">
            <p className="eyebrow">Account security</p>
            <h2 id="reset-title">
              {resetTarget.id === user.id ? "Change your password" : `Set password for ${resetTarget.name}`}
            </h2>
            <p className="account-intro">
              Account: <strong>@{resetTarget.username}</strong>. Use at least 8 characters.{" "}
              {resetTarget.id !== user.id
                ? "The user will be signed out of all current sessions."
                : "Your current session will stay signed in."}
            </p>
            {resetError && <ErrorBanner message={resetError} />}
            <form className="reset-form" onSubmit={handleReset}>
              <label className="field-label" htmlFor="reset-password">
                New password
              </label>
              <input
                id="reset-password"
                className="input"
                type="password"
                autoComplete="new-password"
                placeholder="At least 8 characters"
                minLength={8}
                value={resetPassword}
                onChange={(event) => setResetPassword(event.target.value)}
                required
                autoFocus
              />
              <div className="modal-actions">
                <button type="button" className="btn btn-secondary" onClick={closeReset} disabled={resetBusy}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={resetBusy}>
                  {resetBusy ? "Saving…" : "Save password"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}
