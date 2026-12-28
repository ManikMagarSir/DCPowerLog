import { useState, type FormEvent } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { api, errorMessage } from "./api";
import { useAuth } from "./auth";
import { FullPageLoader, TimesGlobalLogo } from "./ui";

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
      <div className="login-shell">
        <header className="login-header">
          <TimesGlobalLogo />
          <span className="login-product">DCPowerLog</span>
        </header>

        <section className="login-card">
          <h1>Sign in</h1>
          <p className="login-intro">Main Data Center daily inspection checklist · REV. 05</p>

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
              name="username"
              className="input"
              type="text"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              placeholder="e.g. ram.shrestha…"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              required
            />

            <label className="field-label" htmlFor="login-password">
              Password
            </label>
            <input
              id="login-password"
              name="password"
              className="input"
              type="password"
              autoComplete="current-password"
              placeholder="Enter your password…"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
            />

            <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
              {busy ? "Signing In…" : "Sign In"}
            </button>
          </form>

          <p className="login-footnote">Accounts are created by your administrator.</p>
        </section>

        <p className="login-legal">
          This app records checks and shows the procedure. It does not control equipment. Follow site
          safety rules and get Electrical Head authorization before any switching.
        </p>
      </div>
    </div>
  );
}
