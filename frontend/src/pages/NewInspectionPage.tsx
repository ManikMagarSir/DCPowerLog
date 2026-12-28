import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api, errorMessage } from "../api";
import { useAuth } from "../auth";
import { SHIFT_OPTIONS } from "../constants";
import { ErrorBanner, currentLocalTime, todayLocalDate } from "../ui";

export default function NewInspectionPage() {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [date, setDate] = useState(todayLocalDate());
  const [shift, setShift] = useState("");
  const [inspectionTime, setInspectionTime] = useState(currentLocalTime());
  const [site, setSite] = useState("Main Data Center");
  const [handedOverTo, setHandedOverTo] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function handleStart(event: FormEvent) {
    event.preventDefault();
    setError("");
    if (!date) {
      setError("Choose the inspection date.");
      return;
    }
    if (!inspectionTime) {
      setError("Enter the inspection time.");
      return;
    }
    if (!site.trim()) {
      setError("Enter the DC / site name.");
      return;
    }

    setBusy(true);
    try {
      const response = await api.createInspection({
        date,
        shift,
        inspectionTime,
        site: site.trim(),
        handedOverTo: handedOverTo.trim(),
      });
      navigate(`/inspections/${response.inspection.id}/edit`, { replace: true });
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <div className="narrow-page">
      <div className="page-head">
        <div>
          <Link to="/" className="back-link">
            ← Back to Inspections
          </Link>
          <p className="eyebrow">New record · REV. 05</p>
          <h1>Start a Daily Inspection</h1>
          <p className="page-sub">
            Add the shift details first. The full checklist opens next, and you can save a draft at any time.
          </p>
        </div>
      </div>

      {error && <ErrorBanner message={error} />}

      <form className="card setup-card" onSubmit={handleStart}>
        <div className="section-head">
          <span className="section-number">01</span>
          <h2>Inspection Details</h2>
        </div>

        <div className="meta-grid header-grid">
          <div>
            <label className="field-label" htmlFor="new-date">
              Date <span className="req">*</span>
            </label>
            <input
              id="new-date"
              name="date"
              className="input"
              type="date"
              value={date}
              onChange={(event) => setDate(event.target.value)}
              required
            />
          </div>
          <div>
            <label className="field-label" htmlFor="new-shift">
              Shift
            </label>
            <input
              id="new-shift"
              name="shift"
              className="input"
              autoComplete="off"
              list="shift-options"
              placeholder="e.g. A, B, C, or Day…"
              value={shift}
              onChange={(event) => setShift(event.target.value)}
            />
            <datalist id="shift-options">
              {SHIFT_OPTIONS.map((option) => (
                <option key={option} value={option} />
              ))}
            </datalist>
          </div>
          <div>
            <label className="field-label" htmlFor="new-staff">
              Staff name
            </label>
            <input
              id="new-staff"
              name="staffName"
              className="input"
              value={user?.name ?? ""}
              readOnly
              disabled
            />
          </div>
          <div>
            <label className="field-label" htmlFor="new-time">
              Inspection time <span className="req">*</span>
            </label>
            <input
              id="new-time"
              name="inspectionTime"
              className="input"
              type="time"
              value={inspectionTime}
              onChange={(event) => setInspectionTime(event.target.value)}
              required
            />
          </div>
          <div>
            <label className="field-label" htmlFor="new-site">
              DC / Site <span className="req">*</span>
            </label>
            <input
              id="new-site"
              name="site"
              className="input"
              autoComplete="off"
              value={site}
              onChange={(event) => setSite(event.target.value)}
              required
            />
          </div>
          <div>
            <label className="field-label" htmlFor="new-handover">
              Handover to
            </label>
            <input
              id="new-handover"
              name="handedOverTo"
              className="input"
              autoComplete="off"
              placeholder="Name, or N/A…"
              value={handedOverTo}
              onChange={(event) => setHandedOverTo(event.target.value)}
            />
          </div>
        </div>

        <div className="setup-note">
          <strong>Before you start:</strong> this app records checks only. Do not operate breakers, ATS
          controls, generator selectors, UPS breakers, or release circuits. Visual checks only unless
          the Electrical Head authorizes the work.
        </div>

        <div className="setup-actions">
          <Link to="/" className="btn btn-secondary">
            Cancel
          </Link>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? "Creating Draft…" : "Start Inspection →"}
          </button>
        </div>
      </form>
    </div>
  );
}
