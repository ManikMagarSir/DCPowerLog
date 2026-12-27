import { useState, type FormEvent } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { api, errorMessage } from "./api";
import { useAuth } from "./auth";
import { FullPageLoader } from "./ui";

export default function LoginPage() {
  const { user, loading, refresh } = useAuth();
  const navigate = useNavigate();

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  if (loading) {
    return (
      <div className="login-loading">
        <FullPageLoader label="Checking your session…" />
      </div>
    );
  }
  if (user) {
    return <Navigate to="/" replace />;
  }

  async function handleLogin(event: FormEvent) {
    event.preventDefault();
    if (!username.trim() || !password) {
      setError("Enter your username and password.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await api.login(username.trim(), password);
      await refresh();
      navigate("/", { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login-page">
      <section className="login-brand">
        <div className="login-brand-top">
          <div className="brand-mark brand-mark-large" aria-hidden="true">
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none">
              <path d="M13.2 2.5 4.8 13.4h5.4l-1.3 8.1 8.3-11h-5.3z" fill="currentColor" />
            </svg>
          </div>
          <div>
            <div className="brand-name brand-name-light">DCPowerLog</div>
            <div className="brand-sub brand-sub-light">Main Data Center · Daily inspection</div>
          </div>
        </div>

        <div className="login-brand-body">
          <p className="eyebrow">Daily inspection checklist</p>
          <h1>One controlled record for every shift.</h1>
          <p className="login-lead">
            Complete the REV. 05 checklist, record readings, and keep Level 1 troubleshooting and
            escalation details in one place.
          </p>
          <ul className="login-points">
            <li>Username and password sign-in</li>
            <li>Accounts are created by your Admin</li>
            <li>Submit, review, verify, and print site records</li>
          </ul>
        </div>

        <p className="login-safety">
          This app records checks and shows the procedure. It does not control equipment. Follow the
          site safety rules and get Electrical Head authorization before any switching.
        </p>
      </section>

      <section className="login-panel">
        <div className="login-card">
          <div className="login-card-head">
            <span className="login-step">Staff sign in</span>
            <h2>Sign in to your account</h2>
            <p>Use the username and password given to you by your Admin.</p>
          </div>

          {error && (
            <div className="banner banner-error" role="alert">
              {error}
            </div>
          )}

          <form className="login-form" onSubmit={handleLogin}>
            <label className="field-label" htmlFor="login-username">
              Username
            </label>
            <input
              id="login-username"
              className="input"
              type="text"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              placeholder="e.g. ram.shrestha"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              required
              autoFocus
            />

            <label className="field-label" htmlFor="login-password">
              Password
            </label>
            <input
              id="login-password"
              className="input"
              type="password"
              autoComplete="current-password"
              placeholder="Enter your password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
            />

            <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
              {busy ? "Signing in…" : "Sign in"}
            </button>
          </form>

          <p className="login-footnote">
            Do not have an account? Ask your Admin to create one for you.
          </p>
        </div>
      </section>
    </div>
  );
}
