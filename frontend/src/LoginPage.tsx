import { useEffect, useState, type FormEvent } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { api, errorMessage } from "./api";
import { useAuth } from "./auth";
import { FullPageLoader } from "./ui";

const EMAIL_DOMAIN = "timesglobal.com.np";

function completeEmail(value: string): string {
  const trimmed = value.trim().toLowerCase();
  return trimmed.includes("@") ? trimmed : `${trimmed}@${EMAIL_DOMAIN}`;
}

export default function LoginPage() {
  const { user, loading, refresh } = useAuth();
  const navigate = useNavigate();

  const [step, setStep] = useState<"email" | "code">("email");
  const [emailInput, setEmailInput] = useState("");
  const [sentEmail, setSentEmail] = useState("");
  const [code, setCode] = useState("");
  const [fullName, setFullName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => {
      setCooldown((value) => (value > 0 ? value - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown > 0]); // eslint-disable-line react-hooks/exhaustive-deps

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

  async function sendCode(targetEmail: string) {
    setBusy(true);
    setError("");
    try {
      const response = await api.requestOtp(targetEmail);
      setSentEmail(targetEmail);
      setCooldown(response.resendAfterSeconds);
      setCode("");
      setStep("code");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  function handleRequest(event: FormEvent) {
    event.preventDefault();
    const target = completeEmail(emailInput);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(target) || !target.endsWith(`@${EMAIL_DOMAIN}`)) {
      setError(`Use your official email address ending with @${EMAIL_DOMAIN}.`);
      return;
    }
    void sendCode(target);
  }

  async function handleVerify(event: FormEvent) {
    event.preventDefault();
    if (!/^\d{6}$/.test(code.trim())) {
      setError("Enter the 6-digit code from the email.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await api.verifyOtp(sentEmail, code.trim(), fullName.trim());
      await refresh();
      navigate("/", { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const preview = completeEmail(emailInput || "your.name");
  const localOnly = !emailInput.includes("@");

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
            <li>Official email sign-in with a one-time code</li>
            <li>All 11 sections, including corrective actions</li>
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
            <h2>{step === "email" ? "Use your official email" : "Check your inbox"}</h2>
            <p>
              {step === "email"
                ? "We will send a 6-digit code to your Times Global email address."
                : `We sent a 6-digit code to ${sentEmail}. It is valid for 10 minutes.`}
            </p>
          </div>

          {error && (
            <div className="banner banner-error" role="alert">
              {error}
            </div>
          )}

          {step === "email" ? (
            <form className="login-form" onSubmit={handleRequest}>
              <label className="field-label" htmlFor="login-email">
                Official email
              </label>
              <div className="email-input-wrap">
                <input
                  id="login-email"
                  className="input email-input"
                  type="text"
                  inputMode="email"
                  autoComplete="email"
                  autoCapitalize="none"
                  spellCheck={false}
                  placeholder="your.name"
                  value={emailInput}
                  onChange={(event) => setEmailInput(event.target.value)}
                  required
                  autoFocus
                />
                {localOnly && <span className="email-suffix">@{EMAIL_DOMAIN}</span>}
              </div>
              <p className="field-hint">
                Use your full official address. Example: <strong>{preview}</strong>
              </p>
              <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
                {busy ? "Sending code…" : "Send sign-in code"}
              </button>
            </form>
          ) : (
            <form className="login-form" onSubmit={handleVerify}>
              <label className="field-label" htmlFor="login-code">
                6-digit code
              </label>
              <input
                id="login-code"
                className="input code-input"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                placeholder="000000"
                value={code}
                onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
                required
                autoFocus
              />

              <label className="field-label" htmlFor="login-name">
                Full name <span className="optional">(only needed on first sign-in)</span>
              </label>
              <input
                id="login-name"
                className="input"
                type="text"
                autoComplete="name"
                placeholder="e.g. Ram Bahadur Shrestha"
                value={fullName}
                onChange={(event) => setFullName(event.target.value)}
              />

              <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
                {busy ? "Checking code…" : "Sign in"}
              </button>

              <div className="login-actions-row">
                <button
                  type="button"
                  className="btn btn-link"
                  onClick={() => void sendCode(sentEmail)}
                  disabled={busy || cooldown > 0}
                >
                  {cooldown > 0 ? `Resend code in ${cooldown}s` : "Resend code"}
                </button>
                <button
                  type="button"
                  className="btn btn-link"
                  onClick={() => {
                    setStep("email");
                    setError("");
                    setCode("");
                  }}
                  disabled={busy}
                >
                  Use a different email
                </button>
              </div>
            </form>
          )}

          <p className="login-footnote">
            Access is limited to @{EMAIL_DOMAIN} accounts. Codes are single-use and expire quickly.
          </p>
        </div>
      </section>
    </div>
  );
}
