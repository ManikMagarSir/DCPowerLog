import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, errorMessage } from "../api";
import type { Template } from "../types";
import { ErrorBanner, FullPageLoader, ReferenceTableView } from "../ui";

export default function ReferencePage() {
  const [template, setTemplate] = useState<Template | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    api
      .template()
      .then((response) => {
        if (!cancelled) setTemplate(response.template);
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

  if (loading) return <FullPageLoader label="Loading reference…" />;
  if (error || !template) {
    return (
      <div>
        <ErrorBanner message={error || "Could not load the reference."} />
        <Link to="/" className="btn btn-secondary">
          Back to inspections
        </Link>
      </div>
    );
  }

  const referenceSections = template.sections.filter((section) => section.kind === "reference");

  return (
    <div>
      <div className="page-head no-print">
        <div>
          <p className="eyebrow">Quick reference · {template.revision}</p>
          <h1>Safety &amp; Level 1 troubleshooting</h1>
          <p className="page-sub">
            Keep these rules and first-level actions available during every inspection.
          </p>
        </div>
        <button type="button" className="btn btn-secondary" onClick={() => window.print()}>
          Print reference
        </button>
      </div>

      <article className="print-area">
        <div className="print-only print-header">
          <div>
            <strong>DATA CENTER / DAILY INSPECTION</strong>
            <span>{template.revision}</span>
          </div>
          <h1>{template.title}</h1>
        </div>

        <div className="danger-banner">
          <strong>DANGER</strong>
          <span>{template.dangerNotice.replace(/^DANGER\s*—\s*/, "")}</span>
        </div>

        <section className="card section-card">
          <div className="section-head">
            <span className="section-number">!</span>
            <h3>Safety rules</h3>
          </div>
          <ul className="safety-list">
            {template.safetyRules.map((rule, index) => (
              <li key={index}>{rule}</li>
            ))}
          </ul>
          <p className="stop-note">{template.safetyStop}</p>
        </section>

        {referenceSections.map((section) => (
          <section className="card section-card" key={section.id}>
            <div className="section-head">
              <span className="section-number">{section.number}</span>
              <h3>{section.title}</h3>
            </div>
            {section.reference && <ReferenceTableView table={section.reference} />}
          </section>
        ))}

        <section className="card section-card">
          <div className="section-head">
            <span className="section-number">11</span>
            <h3>First-level action &amp; escalation record</h3>
          </div>
          {template.escalationGuidance.map((line, index) => (
            <p key={index} className="guidance-line">
              {line}
            </p>
          ))}
          <p className="approval-note">{template.approvalNote}</p>
        </section>

        <div className="print-only print-footer">{template.footer}</div>
      </article>
    </div>
  );
}
