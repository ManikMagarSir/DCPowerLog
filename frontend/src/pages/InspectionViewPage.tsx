import { useEffect, useState, type ReactNode } from "react";
import { Link, useParams } from "react-router-dom";
import { ApiError, api, errorMessage } from "../api";
import { useAuth } from "../auth";
import type { Inspection, Template, TemplateSection } from "../types";
import { ErrorBanner, FullPageLoader, ReferenceTableView, StatusBadge, formatDateTime } from "../ui";
import { progressFor } from "../validation";

const RESULT_LABELS: Record<string, string> = {
  resolved: "Resolved",
  unresolved: "Unresolved",
  unsafe: "Unsafe to attempt",
};

function statusPill(answerStatus?: string): ReactNode {
  if (answerStatus === "ok") return <span className="status-pill ok">OK</span>;
  if (answerStatus === "not_ok") return <span className="status-pill not-ok">Not OK</span>;
  return <span className="status-pill none">Not answered</span>;
}

export default function InspectionViewPage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();

  const [templateState, setTemplate] = useState<Template | null>(null);
  const [inspectionState, setInspection] = useState<Inspection | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [comment, setComment] = useState("");
  const [commentError, setCommentError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    if (!id) {
      setLoadError("No inspection was selected.");
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadError("");
    Promise.all([api.template(), api.getInspection(id)])
      .then(([templateResponse, inspectionResponse]) => {
        if (cancelled) return;
        setTemplate(templateResponse.template);
        setInspection(inspectionResponse.inspection);
      })
      .catch((err) => {
        if (!cancelled) setLoadError(errorMessage(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  if (loading) return <FullPageLoader label="Loading inspection…" />;
  if (loadError || !templateState || !inspectionState || !user) {
    return (
      <div>
        <ErrorBanner message={loadError || "This inspection could not be loaded."} />
        <Link to="/" className="btn btn-secondary">
          Back to inspections
        </Link>
      </div>
    );
  }

  const template: Template = templateState;
  const inspection: Inspection = inspectionState;
  const progress = progressFor(template, inspection);
  const canEdit =
    inspection.ownerId === user.id &&
    (inspection.status === "draft" || inspection.status === "returned");
  const isVerifier = user.role === "verifier" || user.role === "admin";
  const isOwnRecord = inspection.ownerId === user.id;
  const canReview = isVerifier && inspection.status === "submitted" && !isOwnRecord;

  const groups: Array<[string, TemplateSection[]]> = [];
  for (const section of template.sections) {
    const existing = groups.find(([name]) => name === section.group);
    if (existing) existing[1].push(section);
    else groups.push([section.group, [section]]);
  }

  async function handleVerify() {
    if (!inspection) return;
    if (!window.confirm("Verify this inspection? The record will be locked as verified.")) return;
    setBusy(true);
    setActionError("");
    try {
      const response = await api.verifyInspection(inspection.id);
      setInspection(response.inspection);
    } catch (err) {
      setActionError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleReturn() {
    if (!inspection) return;
    setActionError("");
    setCommentError("");
    if (!comment.trim()) {
      setCommentError("Add a comment that explains what must be corrected.");
      return;
    }
    setBusy(true);
    try {
      const response = await api.returnInspection(inspection.id, comment.trim());
      setInspection(response.inspection);
      setComment("");
    } catch (err) {
      const detail =
        err instanceof ApiError ? err.details.find((item) => item.field === "comment") : undefined;
      if (detail) setCommentError(detail.message);
      else setActionError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  function renderMetaFields(section: TemplateSection): ReactNode {
    if (section.fields.length === 0) return null;
    return (
      <div className="view-meta-grid">
        {section.fields.map((field) => (
          <div className="view-meta" key={field.id}>
            <span className="view-meta-label">{field.label}</span>
            <span className="view-meta-value">{inspection?.meta[field.id] || "—"}</span>
          </div>
        ))}
      </div>
    );
  }

  function renderMetaTables(section: TemplateSection): ReactNode {
    return section.tables.map((table) => (
      <div className="table-wrap sub-table-wrap" key={table.id}>
        <table className="data-table view-table">
          <thead>
            <tr>
              {table.columns.map((column) => (
                <th key={column}>{column}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {table.rows.map((row) => (
              <tr key={row.id}>
                <th scope="row">{row.label}</th>
                {row.cells.map((cell) => (
                  <td key={cell.id}>{inspection?.meta[cell.id] || "—"}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    ));
  }

  function renderChecklistSection(section: TemplateSection): ReactNode {
    return (
      <section className="print-section" id={`section-${section.id}`} key={section.id}>
        <div className="section-head">
          <span className="section-number">{section.number}</span>
          <h3>{section.title}</h3>
        </div>
        {section.note && <p className="section-note">{section.note}</p>}
        {renderMetaFields(section)}
        <div className="table-wrap">
          <table className="checklist-table view-table">
            <thead>
              <tr>
                <th>Inspection point</th>
                <th>Reading / status</th>
                <th>Result</th>
                <th>Remarks / action</th>
              </tr>
            </thead>
            <tbody>
              {section.items.map((item) => {
                const answer = inspection?.answers[item.id];
                const isNotOk = answer?.status === "not_ok";
                return (
                  <tr key={item.id} className={isNotOk ? "row-not-ok" : ""}>
                    <td className="item-text">
                      <span className="item-id">{item.id}</span>
                      {item.text}
                    </td>
                    <td>{answer?.reading || "—"}</td>
                    <td>{statusPill(answer?.status)}</td>
                    <td className={isNotOk ? "cell-remarks-bad" : undefined}>{answer?.remarks || "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {renderMetaTables(section)}
      </section>
    );
  }

  function renderReadingsSection(section: TemplateSection): ReactNode {
    return (
      <section className="print-section" id={`section-${section.id}`} key={section.id}>
        <div className="section-head">
          <span className="section-number">{section.number}</span>
          <h3>{section.title}</h3>
        </div>
        <div className="readings-view-grid">
          {section.items.map((item) => (
            <div className="reading-view-row" key={item.id}>
              <span>{item.text}</span>
              <strong>{inspection?.dailyReadings[item.id] || "—"}</strong>
            </div>
          ))}
        </div>
      </section>
    );
  }

  function renderReferenceSection(section: TemplateSection): ReactNode {
    if (!section.reference) return null;
    return (
      <section className="print-section" id={`section-${section.id}`} key={section.id}>
        <div className="section-head">
          <span className="section-number">{section.number}</span>
          <h3>{section.title}</h3>
        </div>
        <ReferenceTableView table={section.reference} />
      </section>
    );
  }

  function renderReadonlySection(section: TemplateSection): ReactNode {
    if (section.kind === "reference") return renderReferenceSection(section);
    if (section.kind === "dailyReadings") return renderReadingsSection(section);
    return renderChecklistSection(section);
  }

  function renderCorrectiveAndSafety(): ReactNode {
    const corrective = inspection?.correctiveActions;
    return (
      <section className="print-section" id="corrective-safety" key="corrective-safety">
        <div className="section-head">
          <span className="section-number">CA</span>
          <h3>Corrective actions &amp; safety</h3>
        </div>
        <div className="view-kv-grid">
          <div>
            <span className="view-meta-label">Incidents / alarms / abnormal observations</span>
            <p className="view-long-text">{corrective?.incidents || "—"}</p>
          </div>
          <div>
            <span className="view-meta-label">Action taken / Electrical Head or Operation Head informed</span>
            <p className="view-long-text">{corrective?.actionTaken || "—"}</p>
          </div>
          <div>
            <span className="view-meta-label">Pending maintenance / responsible person / target date</span>
            <p className="view-long-text">{corrective?.pendingMaintenance || "—"}</p>
          </div>
          <div>
            <span className="view-meta-label">AC unit IDs, filter replacements and water system actions</span>
            <p className="view-long-text">{corrective?.acActions || "—"}</p>
          </div>
        </div>

        <h4 className="subhead">Safety rules</h4>
        <ul className="safety-list compact">
          {template.safetyRules.map((rule, index) => (
            <li key={index}>{rule}</li>
          ))}
        </ul>
        <p className="stop-note">{template.safetyStop}</p>

        <div className={`ack-status${inspection?.safetyAck ? " ack-status-ok" : " ack-status-missing"}`}>
          <strong>Safety acknowledgement:</strong>{" "}
          {inspection?.safetyAck
            ? `Confirmed by ${inspection.staffName}.`
            : "Not confirmed by staff."}
        </div>
      </section>
    );
  }

  function renderEscalations(): ReactNode {
    return (
      <section className="print-section" id="escalation-record" key="escalation-record">
        <div className="section-head">
          <span className="section-number">11</span>
          <h3>First-level action &amp; escalation record</h3>
        </div>
        {template.escalationGuidance.map((line, index) => (
          <p className="guidance-line" key={index}>
            {line}
          </p>
        ))}

        {inspection.escalations.length === 0 ? (
          <div className="empty-inline">No escalation records were added.</div>
        ) : (
          inspection.escalations.map((item, index) => (
            <div className="escalation-view" key={index}>
              <div className="escalation-head">
                <h4>Escalation record {index + 1}</h4>
                <span className="muted">
                  {inspection.date || "—"} {inspection.inspectionTime || "—"} · {inspection.staffName}
                </span>
              </div>
              <div className="view-kv-grid">
                <div>
                  <span className="view-meta-label">Equipment ID / fault / alarm code</span>
                  <p className="view-long-text">{item.equipmentFault || "—"}</p>
                </div>
                <div>
                  <span className="view-meta-label">Result</span>
                  <p className="view-long-text">
                    {RESULT_LABELS[item.result] ?? "—"}
                  </p>
                </div>
                <div>
                  <span className="view-meta-label">Initial readings and affected services</span>
                  <p className="view-long-text">{item.initialReadings || "—"}</p>
                </div>
                <div>
                  <span className="view-meta-label">First-level checks and action performed</span>
                  <p className="view-long-text">{item.actionTaken || "—"}</p>
                </div>
                <div>
                  <span className="view-meta-label">
                    Electrical Head switching authorization (name / time / reference) and SOP, if applicable
                  </span>
                  <p className="view-long-text">{item.authorization || "—"}</p>
                </div>
                <div>
                  <span className="view-meta-label">Readings after action / verification</span>
                  <p className="view-long-text">{item.postReadings || "—"}</p>
                </div>
                <div>
                  <span className="view-meta-label">
                    Electrical Head / Operation Head notified (time / name / method) or reason not required
                  </span>
                  <p className="view-long-text">{item.notified || "—"}</p>
                </div>
                <div>
                  <span className="view-meta-label">Staff signature / supervisor verification</span>
                  <p className="view-long-text">{item.supervisorVerification || "—"}</p>
                </div>
                {(item.result === "unresolved" || item.ticket || item.owner || item.targetDate) && (
                  <div className="span-2">
                    <span className="view-meta-label">Ticket / pending action / owner / target date</span>
                    <p className="view-long-text">
                      {[item.ticket, item.owner, item.targetDate].filter(Boolean).join(" · ") || "—"}
                    </p>
                  </div>
                )}
              </div>
            </div>
          ))
        )}
        <p className="approval-note">{template.approvalNote}</p>
      </section>
    );
  }

  return (
    <div className="view-page">
      <div className="page-head no-print">
        <div>
          <Link to="/" className="back-link">
            ← Inspections
          </Link>
          <p className="eyebrow">Inspection record · {inspection.templateRevision}</p>
          <h1>{inspection.site || "Main Data Center"} daily inspection</h1>
          <p className="page-sub">
            {inspection.date || "No date"} · {inspection.shift || "No shift"} · {inspection.staffName}
          </p>
        </div>
        <div className="page-head-actions">
          <StatusBadge status={inspection.status} />
          <button type="button" className="btn btn-secondary" onClick={() => window.print()}>
            Print
          </button>
          {canEdit && (
            <Link to={`/inspections/${inspection.id}/edit`} className="btn btn-primary">
              {inspection.status === "returned" ? "Edit and resubmit" : "Continue draft"}
            </Link>
          )}
        </div>
      </div>

      {actionError && <ErrorBanner message={actionError} />}

      {inspection.status === "draft" && (
        <div className="banner banner-info no-print">
          <div>
            <strong>Draft record.</strong> {canEdit ? "This record is not submitted yet. Complete it and submit for verification." : "Only the owner can edit it until it is submitted."}
          </div>
        </div>
      )}
      {inspection.status === "submitted" && (
        <div className="banner banner-info no-print">
          <div>
            <strong>Submitted {formatDateTime(inspection.submittedAt)}.</strong>{" "}
            {isOwnRecord && isVerifier
              ? "This record is waiting for another verifier or admin. You cannot verify your own inspection."
              : "Waiting for a verifier to review the record."}
          </div>
        </div>
      )}
      {inspection.status === "verified" && (
        <div className="banner banner-success no-print">
          <div>
            <strong>Verified by {inspection.verifiedByName || "a verifier"}</strong> on{" "}
            {formatDateTime(inspection.verifiedAt)}. The record is locked.
          </div>
        </div>
      )}
      {inspection.status === "returned" && (
        <div className="banner banner-warn">
          <div>
            <strong>Returned for correction</strong>
            {inspection.returnedByName ? ` by ${inspection.returnedByName}` : ""} on{" "}
            {formatDateTime(inspection.returnedAt)}: {inspection.returnComment}
          </div>
        </div>
      )}

      {canReview && (
        <section className="card review-panel no-print">
          <div className="review-head">
            <div>
              <h2>Verifier review</h2>
              <p className="muted">
                Check the record and readings. Verify locks the record. Return sends it back to the staff member with your comment.
              </p>
            </div>
            <button type="button" className="btn btn-success" onClick={() => void handleVerify()} disabled={busy}>
              {busy ? "Working…" : "Verify inspection"}
            </button>
          </div>
          <div className="review-return">
            <label className="field-label" htmlFor="return-comment">
              Return comment <span className="optional">(needed only to return the record)</span>
            </label>
            <textarea
              id="return-comment"
              className={`input${commentError ? " input-invalid" : ""}`}
              rows={2}
              placeholder="Tell the staff member what must be corrected."
              value={comment}
              onChange={(event) => setComment(event.target.value)}
            />
            {commentError && <p className="field-error">{commentError}</p>}
            <button
              type="button"
              className="btn btn-outline-danger"
              onClick={() => void handleReturn()}
              disabled={busy}
            >
              Return for correction
            </button>
          </div>
        </section>
      )}

      <article className="print-area card view-card">
        <div className="print-only print-runhead">
          <span>DATA CENTER / DAILY INSPECTION</span>
          <span>{inspection.templateRevision}</span>
        </div>

        <div className="view-title-block">
          <p className="eyebrow">{inspection.templateRevision} · Controlled site record</p>
          <h1>{template.title}</h1>
          <p>{template.subtitle}</p>
        </div>

        <div className="danger-banner print-tight">
          <strong>DANGER</strong>
          <span>{template.dangerNotice.replace(/^DANGER\s*—\s*/, "")}</span>
        </div>

        <div className="view-meta-grid header-view-grid">
          <div className="view-meta">
            <span className="view-meta-label">Date</span>
            <span className="view-meta-value">{inspection.date || "—"}</span>
          </div>
          <div className="view-meta">
            <span className="view-meta-label">Shift</span>
            <span className="view-meta-value">{inspection.shift || "—"}</span>
          </div>
          <div className="view-meta">
            <span className="view-meta-label">Staff name</span>
            <span className="view-meta-value">{inspection.staffName}</span>
          </div>
          <div className="view-meta">
            <span className="view-meta-label">Inspection time</span>
            <span className="view-meta-value">{inspection.inspectionTime || "—"}</span>
          </div>
          <div className="view-meta">
            <span className="view-meta-label">DC / Site</span>
            <span className="view-meta-value">{inspection.site || "—"}</span>
          </div>
          <div className="view-meta">
            <span className="view-meta-label">Handover to</span>
            <span className="view-meta-value">{inspection.handedOverTo || "—"}</span>
          </div>
        </div>

        <div className="view-summary-strip">
          <span>
            <strong>{progress.answered}</strong> of {progress.total} checklist items answered
          </span>
          <span>
            <strong>{progress.notOk}</strong> Not OK
          </span>
          <span>
            <strong>{inspection.escalations.length}</strong> escalation{" "}
            {inspection.escalations.length === 1 ? "record" : "records"}
          </span>
          <span>Status: {inspection.status}</span>
        </div>

        {groups.map(([group, sections]) => (
          <section className="print-group" key={group}>
            <h2>{group === "Troubleshooting reference" ? "Level 1 troubleshooting reference" : group}</h2>
            {sections.map((section) => (
              <div key={section.id}>
                {renderReadonlySection(section)}
                {section.id === "s8" && renderCorrectiveAndSafety()}
              </div>
            ))}
          </section>
        ))}

        {renderEscalations()}

        <section className="print-section signoff-section">
          <div className="signoff-grid">
            <div>
              <span className="view-meta-label">Inspected by</span>
              <strong>{inspection.staffName}</strong>
              <small>{inspection.staffEmail}</small>
              <small>Submitted: {formatDateTime(inspection.submittedAt)}</small>
            </div>
            <div>
              <span className="view-meta-label">Signature</span>
              <strong className="signature-script">{inspection.staffName}</strong>
              <small>Electronic sign-off by account</small>
            </div>
            <div>
              <span className="view-meta-label">Verified by</span>
              <strong>{inspection.verifiedByName || "Not verified"}</strong>
              {inspection.verifiedByEmail && <small>{inspection.verifiedByEmail}</small>}
              <small>
                {inspection.verifiedAt
                  ? `Verified: ${formatDateTime(inspection.verifiedAt)}`
                  : "Pending supervisor verification"}
              </small>
            </div>
          </div>
        </section>

        <div className="print-only print-footer">{template.footer}</div>
      </article>
    </div>
  );
}
