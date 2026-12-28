import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, Navigate } from "react-router-dom";
import { api, errorMessage } from "../api";
import { useAuth } from "../auth";
import { ROLES, roleWithArticle } from "../constants";
import type { Role, User } from "../types";
import { ErrorBanner, FullPageLoader, formatDateTime } from "../ui";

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

type FormErrors = Partial<Record<keyof NewAccountForm, string>>;

export default function AdminUsersPage() {
  const { user } = useAuth();
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busyId, setBusyId] = useState("");

  const [form, setForm] = useState<NewAccountForm>(EMPTY_FORM);
  const [formErrors, setFormErrors] = useState<FormErrors>({});
  const [creating, setCreating] = useState(false);
  const errorRef = useRef<HTMLDivElement | null>(null);
  const modalRef = useRef<HTMLElement | null>(null);
  const resetInputRef = useRef<HTMLInputElement | null>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);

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

  useEffect(() => {
    if (!resetTarget) return;
    resetInputRef.current?.focus();
    return () => {
      returnFocusRef.current?.focus();
    };
  }, [resetTarget]);

  useEffect(() => {
    if (!resetTarget) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        if (!resetBusy) closeReset();
        return;
      }
      if (event.key !== "Tab" || !modalRef.current) return;
      const focusable = modalRef.current.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      );
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [resetTarget, resetBusy]);

  if (user?.role !== "admin") {
    return <Navigate to="/" replace />;
  }

  function clearFormError(field: keyof NewAccountForm) {
    setFormErrors((current) => {
      if (!current[field]) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
  }

  async function handleCreate(event: FormEvent) {
    event.preventDefault();
    const nextErrors: FormErrors = {};
    if (!form.name.trim()) nextErrors.name = "Enter the user's full name.";
    if (!/^[a-zA-Z0-9._-]{3,32}$/.test(form.username.trim())) {
      nextErrors.username = "Use 3 to 32 letters, numbers, dots, underscores, or hyphens.";
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
      nextErrors.email = "Enter a valid official email address.";
    }
    if (form.password.length < 8) nextErrors.password = "Use at least 8 characters.";
    setFormErrors(nextErrors);
    setError("");
    setMessage("");
    const firstError = (Object.keys(nextErrors) as (keyof NewAccountForm)[])[0];
    if (firstError) {
      document.getElementById(`new-${firstError}`)?.focus();
      return;
    }
    setCreating(true);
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
      setFormErrors({});
      setMessage(
        `${response.user.name} can now sign in with the username “${response.user.username}”.`,
      );
    } catch (err) {
      const message = errorMessage(err);
      setError(message);
      const lower = message.toLowerCase();
      const serverErrors: FormErrors = {};
      if (lower.includes("username")) serverErrors.username = message;
      if (lower.includes("email")) serverErrors.email = message;
      if (lower.includes("password")) serverErrors.password = message;
      if (lower.includes("name")) serverErrors.name = message;
      setFormErrors(serverErrors);
      errorRef.current?.focus();
    } finally {
      setCreating(false);
    }
  }

  function openReset(target: User) {
    returnFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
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
      setMessage(`${response.user.name} is now ${roleWithArticle(role)}.`);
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
            ← Admin Overview
          </Link>
          <p className="eyebrow">Administration</p>
          <h1>Users &amp; Accounts</h1>
          <p className="page-sub">
            Create user accounts, assign roles, and set or reset passwords. Staff sign in with their
            username and password.
          </p>
        </div>
      </div>

      <div className="banner banner-info">
        <div>
          <strong>Roles:</strong> {ROLES.map((role) => role.help).join(". ")}. Set{" "}
          <code>ADMIN_USERNAME</code> and <code>ADMIN_PASSWORD</code> in the server settings to create
          the first Admin. A verifier cannot verify or return their own inspection.
        </div>
      </div>

      {error && (
        <div ref={errorRef} tabIndex={-1}>
          <ErrorBanner message={error} />
        </div>
      )}
      {message && (
        <div className="banner banner-success" role="status">
          {message}
        </div>
      )}

      <section className="card account-card">
        <div className="panel-head">
          <div>
            <p className="eyebrow">New account</p>
            <h2>Create User Account</h2>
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
              name="name"
              className={`input${formErrors.name ? " input-invalid" : ""}`}
              type="text"
              placeholder="e.g. Ram Bahadur Shrestha…"
              autoComplete="off"
              aria-invalid={formErrors.name ? true : undefined}
              aria-describedby={formErrors.name ? "new-name-error" : undefined}
              value={form.name}
              onChange={(event) => {
                setForm({ ...form, name: event.target.value });
                clearFormError("name");
              }}
              required
            />
            {formErrors.name && (
              <p className="field-error" id="new-name-error">
                {formErrors.name}
              </p>
            )}
          </div>
          <div className="field">
            <label className="field-label" htmlFor="new-username">
              Username
            </label>
            <input
              id="new-username"
              name="username"
              className={`input${formErrors.username ? " input-invalid" : ""}`}
              type="text"
              placeholder="e.g. ram.shrestha…"
              autoCapitalize="none"
              autoComplete="off"
              spellCheck={false}
              minLength={3}
              maxLength={32}
              aria-invalid={formErrors.username ? true : undefined}
              aria-describedby={formErrors.username ? "new-username-error" : undefined}
              value={form.username}
              onChange={(event) => {
                setForm({ ...form, username: event.target.value });
                clearFormError("username");
              }}
              required
            />
            {formErrors.username && (
              <p className="field-error" id="new-username-error">
                {formErrors.username}
              </p>
            )}
          </div>
          <div className="field">
            <label className="field-label" htmlFor="new-email">
              Official email
            </label>
            <input
              id="new-email"
              name="email"
              className={`input${formErrors.email ? " input-invalid" : ""}`}
              type="email"
              inputMode="email"
              placeholder="name@timesglobal.com.np…"
              autoComplete="off"
              spellCheck={false}
              aria-invalid={formErrors.email ? true : undefined}
              aria-describedby={formErrors.email ? "new-email-error" : undefined}
              value={form.email}
              onChange={(event) => {
                setForm({ ...form, email: event.target.value });
                clearFormError("email");
              }}
              required
            />
            {formErrors.email && (
              <p className="field-error" id="new-email-error">
                {formErrors.email}
              </p>
            )}
          </div>
          <div className="field">
            <label className="field-label" htmlFor="new-role">
              Role
            </label>
            <select
              id="new-role"
              name="role"
              className="input"
              autoComplete="off"
              value={form.role}
              onChange={(event) => setForm({ ...form, role: event.target.value as Role })}
            >
              {ROLES.map((role) => (
                <option key={role.value} value={role.value}>
                  {role.label}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label className="field-label" htmlFor="new-password">
              Password
            </label>
            <input
              id="new-password"
              name="newPassword"
              className={`input${formErrors.password ? " input-invalid" : ""}`}
              type="password"
              placeholder="At least 8 characters…"
              autoComplete="new-password"
              minLength={8}
              aria-invalid={formErrors.password ? true : undefined}
              aria-describedby={formErrors.password ? "new-password-error" : undefined}
              value={form.password}
              onChange={(event) => {
                setForm({ ...form, password: event.target.value });
                clearFormError("password");
              }}
              required
            />
            {formErrors.password && (
              <p className="field-error" id="new-password-error">
                {formErrors.password}
              </p>
            )}
          </div>
          <div className="account-form-actions">
            <button type="submit" className="btn btn-primary" disabled={creating}>
              {creating ? "Creating…" : "Create Account"}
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
                        {ROLES.map((role) => (
                          <option key={role.value} value={role.value}>
                            {role.label}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="cell-nowrap">{formatDateTime(item.lastLoginAt)}</td>
                    <td className="cell-nowrap">
                      <button
                        type="button"
                        className="btn btn-small btn-secondary"
                        onClick={() => openReset(item)}
                      >
                        {item.id === user.id ? "Change Password" : "Set Password"}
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
          <section
            ref={modalRef}
            className="modal-card"
            role="dialog"
            aria-modal="true"
            aria-labelledby="reset-title"
          >
            <p className="eyebrow">Account security</p>
            <h2 id="reset-title">
              {resetTarget.id === user.id ? "Change Your Password" : `Set Password for ${resetTarget.name}`}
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
                name="newPassword"
                ref={resetInputRef}
                className="input"
                type="password"
                autoComplete="new-password"
                placeholder="At least 8 characters…"
                minLength={8}
                value={resetPassword}
                onChange={(event) => setResetPassword(event.target.value)}
                required
              />
              <div className="modal-actions">
                <button type="button" className="btn btn-secondary" onClick={closeReset} disabled={resetBusy}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={resetBusy}>
                  {resetBusy ? "Saving…" : "Save Password"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}
