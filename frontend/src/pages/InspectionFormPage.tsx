import { Fragment, useEffect, useMemo, useState, type ReactNode } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import { ApiError, api, buildUpdatePayload, errorDetails, errorMessage } from "../api";
import { useAuth } from "../auth";
import type {
  ChecklistAnswer,
  CorrectiveActions,
  Escalation,
  EscalationResult,
  Inspection,
  MetaField,
  MetaTable,
  Template,
  TemplateSection,
  ValidationIssue,
} from "../types";
import { ErrorBanner, FullPageLoader, ReferenceTableView, StatusBadge } from "../ui";
import { progressFor, validateInspection } from "../validation";

function emptyEscalation(): Escalation {
  return {
    equipmentFault: "",
    initialReadings: "",
    actionTaken: "",
    authorization: "",
    postReadings: "",
    result: "",
    notified: "",
    ticket: "",
    owner: "",
    targetDate: "",
    supervisorVerification: "",
  };
}

const CORRECTIVE_FIELDS: Array<{
  key: keyof CorrectiveActions;
  label: string;
  placeholder: string;
}> = [
  {
    key: "incidents",
    label: "Incidents / alarms / abnormal observations",
    placeholder: "Record alarms, abnormal readings, or observations. Enter None if none.",
  },
  {
    key: "actionTaken",
    label: "Action taken / Electrical Head or Operation Head informed",
    placeholder: "Record the action and who was informed. Enter None if not applicable.",
  },
  {
    key: "pendingMaintenance",
    label: "Pending maintenance / responsible person / target date",
    placeholder: "Record the pending item, owner, and target date. Enter None if none.",
  },
  {
    key: "acActions",
    label: "AC unit IDs, filter replacements and water system actions",
    placeholder: "Record unit IDs and actions. Enter None if not applicable.",
  },
];

interface MetaControlProps {
  field: MetaField;
  value: string;
  invalid: boolean;
  id?: string;
  ariaLabel?: string;
  onChange: (id: string, value: string) => void;
}

function MetaControl({ field, value, invalid, id, ariaLabel, onChange }: MetaControlProps) {
  const className = `input input-sm${invalid ? " input-invalid" : ""}`;
  if (field.kind === "select") {
    return (
      <select
        id={id}
        className={className}
        value={value}
        aria-label={ariaLabel ?? field.label}
        onChange={(event) => onChange(field.id, event.target.value)}
      >
        <option value="">Select…</option>
        {field.options.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    );
  }
  return (
    <input
      id={id}
      className={className}
      type={field.kind === "date" ? "date" : "text"}
      value={value}
      aria-label={ariaLabel ?? field.label}
      placeholder={field.placeholder}
      onChange={(event) => onChange(field.id, event.target.value)}
    />
  );
}

export default function InspectionFormPage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const navigate = useNavigate();

  const [templateState, setTemplate] = useState<Template | null>(null);
  const [inspectionState, setInspection] = useState<Inspection | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [saving, setSaving] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [saveMessage, setSaveMessage] = useState("");
  const [formError, setFormError] = useState("");
  const [issues, setIssues] = useState<ValidationIssue[]>([]);
  const [conflict, setConflict] = useState(false);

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
        setDirty(false);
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

  useEffect(() => {
    if (!dirty) return;
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty]);

  const issueFields = useMemo(() => new Set(issues.map((issue) => issue.field)), [issues]);
  const progress = useMemo(
    () =>
      templateState && inspectionState
        ? progressFor(templateState, inspectionState)
        : { answered: 0, total: 0, notOk: 0 },
    [templateState, inspectionState],
  );
  const groups = useMemo(() => {
    if (!templateState) return [] as Array<[string, TemplateSection[]]>;
    const map = new Map<string, TemplateSection[]>();
    for (const section of templateState.sections) {
      const list = map.get(section.group) ?? [];
      list.push(section);
      map.set(section.group, list);
    }
    return Array.from(map.entries());
  }, [templateState]);

  const editable = Boolean(
    inspectionState &&
      user &&
      inspectionState.ownerId === user.id &&
      (inspectionState.status === "draft" || inspectionState.status === "returned"),
  );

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
  if (!editable) {
    return <Navigate to={`/inspections/${inspectionState.id}`} replace />;
  }

  const template: Template = templateState;
  const inspection: Inspection = inspectionState;
  const hasIssue = (field: string) => issueFields.has(field);
  const busy = saving || submitting;
  const percent = progress.total > 0 ? Math.round((progress.answered / progress.total) * 100) : 0;

  function patchInspection(updater: (current: Inspection) => Inspection) {
    setInspection((current) => (current ? updater(current) : current));
    setDirty(true);
    setSaveMessage("");
    setFormError("");
    setIssues([]);
    setConflict(false);
  }

  function setHeader(
    field: "date" | "shift" | "inspectionTime" | "site" | "handedOverTo",
    value: string,
  ) {
    patchInspection((current) => ({ ...current, [field]: value }));
  }

  function setAnswer(itemId: string, patch: Partial<ChecklistAnswer>) {
    patchInspection((current) => {
      const existing = current.answers[itemId] ?? { reading: "", status: "", remarks: "" };
      return {
        ...current,
        answers: { ...current.answers, [itemId]: { ...existing, ...patch } },
      };
    });
  }

  function setMeta(fieldId: string, value: string) {
    patchInspection((current) => ({ ...current, meta: { ...current.meta, [fieldId]: value } }));
  }

  function setDaily(fieldId: string, value: string) {
    patchInspection((current) => ({
      ...current,
      dailyReadings: { ...current.dailyReadings, [fieldId]: value },
    }));
  }

  function setCorrective(field: keyof CorrectiveActions, value: string) {
    patchInspection((current) => ({
      ...current,
      correctiveActions: { ...current.correctiveActions, [field]: value },
    }));
  }

  function updateEscalation(index: number, patch: Partial<Escalation>) {
    patchInspection((current) => ({
      ...current,
      escalations: current.escalations.map((item, itemIndex) =>
        itemIndex === index ? { ...item, ...patch } : item,
      ),
    }));
  }

  function addEscalation() {
    patchInspection((current) => ({
      ...current,
      escalations: [...current.escalations, emptyEscalation()],
    }));
  }

  function removeEscalation(index: number) {
    patchInspection((current) => ({
      ...current,
      escalations: current.escalations.filter((_, itemIndex) => itemIndex !== index),
    }));
  }

  async function saveDraft(): Promise<Inspection | null> {
    const current = inspection;
    if (!current) return null;
    setSaving(true);
    setSaveMessage("");
    setFormError("");
    setIssues([]);
    setConflict(false);
    try {
      const response = await api.updateInspection(current.id, buildUpdatePayload(current));
      setInspection(response.inspection);
      setDirty(false);
      setSaveMessage(
        `Draft saved at ${new Date().toLocaleTimeString("en-GB", {
          hour: "2-digit",
          minute: "2-digit",
        })}.`,
      );
      return response.inspection;
    } catch (err) {
      setIssues(errorDetails(err));
      setConflict(err instanceof ApiError && err.status === 409);
      setFormError(errorMessage(err));
      return null;
    } finally {
      setSaving(false);
    }
  }

  async function handleSubmit() {
    if (busy) return;
    const found = validateInspection(template, inspection);
    if (found.length > 0) {
      setIssues(found);
      setConflict(false);
      setFormError(
        `The inspection is not complete. Fix ${found.length} ${found.length === 1 ? "item" : "items"} and try again.`,
      );
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }

    setSubmitting(true);
    try {
      const saved = await saveDraft();
      if (!saved) return;
      const response = await api.submitInspection(saved.id);
      setDirty(false);
      navigate(`/inspections/${response.inspection.id}`, { replace: true });
    } catch (err) {
      setIssues(errorDetails(err));
      setConflict(err instanceof ApiError && err.status === 409);
      setFormError(errorMessage(err));
      window.scrollTo({ top: 0, behavior: "smooth" });
    } finally {
      setSubmitting(false);
    }
  }

  function fieldGridItem(field: MetaField): ReactNode {
    const idAttr = `meta-${field.id}`;
    return (
      <div key={field.id}>
        <label className="field-label" htmlFor={idAttr}>
          {field.label}
          {field.required && <span className="req">*</span>}
        </label>
        <MetaControl
          field={field}
          id={idAttr}
          value={inspection.meta[field.id] ?? ""}
          invalid={hasIssue(`meta.${field.id}`)}
          onChange={setMeta}
        />
      </div>
    );
  }

  function renderMetaTable(table: MetaTable): ReactNode {
    return (
      <div className="table-wrap sub-table-wrap" key={table.id}>
        <table className="meta-table">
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
                  <td key={cell.id}>
                    <MetaControl
                      field={cell}
                      value={inspection.meta[cell.id] ?? ""}
                      invalid={hasIssue(`meta.${cell.id}`)}
                      ariaLabel={`${row.label}: ${cell.label}`}
                      onChange={setMeta}
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  function renderChecklistSection(section: TemplateSection): ReactNode {
    return (
      <section className="card section-card" id={`section-${section.id}`} key={section.id}>
        <div className="section-head">
          <span className="section-number">{section.number}</span>
          <h3>{section.title}</h3>
        </div>
        {section.note && <p className="section-note">{section.note}</p>}
        {section.fields.length > 0 && (
          <div className="meta-grid section-fields">{section.fields.map(fieldGridItem)}</div>
        )}
        {section.items.length > 0 && (
          <div className="table-wrap">
            <table className="checklist-table form-table">
              <thead>
                <tr>
                  <th>Inspection point</th>
                  <th>Reading / status</th>
                  <th className="col-choice">OK</th>
                  <th className="col-choice">Not OK</th>
                  <th>Remarks / action</th>
                </tr>
              </thead>
              <tbody>
                {section.items.map((item) => {
                  const answer = inspection.answers[item.id] ?? {
                    reading: "",
                    status: "",
                    remarks: "",
                  };
                  const missingStatus = hasIssue(`answers.${item.id}`);
                  const missingRemark = hasIssue(`answers.${item.id}.remarks`);
                  return (
                    <tr
                      key={item.id}
                      className={[
                        answer.status === "not_ok" ? "row-not-ok" : "",
                        missingStatus || missingRemark ? "row-has-error" : "",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      <td className="item-text">
                        <span className="item-id">{item.id}</span>
                        {item.text}
                      </td>
                      <td>
                        <input
                          className="input input-sm"
                          type="text"
                          value={answer.reading}
                          placeholder="Reading / status"
                          aria-label={`Reading or status for item ${item.id}`}
                          onChange={(event) => setAnswer(item.id, { reading: event.target.value })}
                        />
                      </td>
                      <td className="center">
                        <input
                          type="radio"
                          className="radio"
                          name={`status-${item.id}`}
                          value="ok"
                          checked={answer.status === "ok"}
                          aria-label={`OK for item ${item.id}`}
                          onChange={() => setAnswer(item.id, { status: "ok" })}
                        />
                      </td>
                      <td className="center">
                        <input
                          type="radio"
                          className="radio radio-bad"
                          name={`status-${item.id}`}
                          value="not_ok"
                          checked={answer.status === "not_ok"}
                          aria-label={`Not OK for item ${item.id}`}
                          onChange={() => setAnswer(item.id, { status: "not_ok" })}
                        />
                      </td>
                      <td>
                        <textarea
                          className={`input input-sm remarks-input${
                            (answer.status === "not_ok" && !answer.remarks.trim()) || missingRemark
                              ? " input-invalid"
                              : ""
                          }`}
                          rows={2}
                          value={answer.remarks}
                          placeholder={
                            answer.status === "not_ok"
                              ? "Required: remark or action"
                              : "Remarks / action"
                          }
                          aria-label={`Remarks or action for item ${item.id}`}
                          onChange={(event) => setAnswer(item.id, { remarks: event.target.value })}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {section.tables.map(renderMetaTable)}
      </section>
    );
  }

  function renderReferenceSection(section: TemplateSection): ReactNode {
    if (!section.reference) return null;
    return (
      <details className="card section-card ref-details" key={section.id}>
        <summary>
          <span className="section-head">
            <span className="section-number">{section.number}</span>
            <h3>{section.title}</h3>
          </span>
          <span className="details-hint">Open / close reference table</span>
        </summary>
        <div className="details-body">
          <ReferenceTableView table={section.reference} />
        </div>
      </details>
    );
  }

  function renderSection(section: TemplateSection): ReactNode {
    if (section.kind === "reference") return renderReferenceSection(section);
    if (section.kind === "dailyReadings") {
      return (
        <section className="card section-card" id={`section-${section.id}`} key={section.id}>
          <div className="section-head">
            <span className="section-number">{section.number}</span>
            <h3>{section.title}</h3>
          </div>
          <p className="section-note">Record the actual value for each parameter. All readings are required.</p>
          <div className="readings-grid">
            {section.items.map((item) => {
              const idAttr = `reading-${item.id}`;
              const invalid = hasIssue(`dailyReadings.${item.id}`);
              return (
                <div className="reading-row" key={item.id}>
                  <label htmlFor={idAttr}>
                    {item.text}
                    <span className="req">*</span>
                  </label>
                  <input
                    id={idAttr}
                    className={`input input-sm${invalid ? " input-invalid" : ""}`}
                    type="text"
                    value={inspection.dailyReadings[item.id] ?? ""}
                    placeholder="Reading"
                    onChange={(event) => setDaily(item.id, event.target.value)}
                  />
                </div>
              );
            })}
          </div>
        </section>
      );
    }
    return renderChecklistSection(section);
  }

  function renderCorrectiveAndSafety(): ReactNode {
    return (
      <section className="form-group" id="corrective-safety" key="corrective-safety">
        <h2 className="group-title">Corrective actions &amp; safety</h2>
        <div className="card section-card">
          <div className="section-head">
            <span className="section-number">CA</span>
            <h3>Corrective actions &amp; safety</h3>
          </div>
          <p className="section-note">Write None if there is nothing to report for a field.</p>
          <div className="form-grid two">
            {CORRECTIVE_FIELDS.map((field) => {
              const idAttr = `corrective-${field.key}`;
              const invalid = hasIssue(`correctiveActions.${field.key}`);
              return (
                <div key={field.key} className={field.key === "acActions" ? "span-2" : undefined}>
                  <label className="field-label" htmlFor={idAttr}>
                    {field.label}
                    <span className="req">*</span>
                  </label>
                  <textarea
                    id={idAttr}
                    className={`input${invalid ? " input-invalid" : ""}`}
                    rows={3}
                    placeholder={field.placeholder}
                    value={inspection.correctiveActions[field.key]}
                    onChange={(event) => setCorrective(field.key, event.target.value)}
                  />
                </div>
              );
            })}
          </div>

          <h3 className="subhead">Safety rules</h3>
          <ul className="safety-list">
            {template.safetyRules.map((rule, index) => (
              <li key={index}>{rule}</li>
            ))}
          </ul>
          <p className="stop-note">{template.safetyStop}</p>

          <label className={`ack-box${hasIssue("safetyAck") ? " ack-invalid" : ""}`}>
            <input
              type="checkbox"
              checked={inspection.safetyAck}
              onChange={(event) =>
                patchInspection((current) => ({ ...current, safetyAck: event.target.checked }))
              }
            />
            <span>
              I have read and followed the safety rules. I confirm that the readings and actions in this
              inspection are correct. <span className="req">*</span>
            </span>
          </label>
        </div>
      </section>
    );
  }

  function renderEscalationField(
    index: number,
    key: Exclude<keyof Escalation, "result">,
    label: string,
    options: {
      textarea?: boolean;
      type?: string;
      required?: boolean;
      placeholder?: string;
      spanTwo?: boolean;
      hint?: string;
    } = {},
  ): ReactNode {
    const item = inspection.escalations[index];
    if (!item) return null;
    const idAttr = `escalation-${index}-${key}`;
    const invalid = hasIssue(`escalations.${index}.${key}`);
    return (
      <div key={key} className={options.spanTwo ? "span-2" : undefined}>
        <label className="field-label" htmlFor={idAttr}>
          {label}
          {options.required && <span className="req">*</span>}
        </label>
        {options.textarea ? (
          <textarea
            id={idAttr}
            className={`input${invalid ? " input-invalid" : ""}`}
            rows={2}
            placeholder={options.placeholder}
            value={item[key]}
            onChange={(event) =>
              updateEscalation(index, { [key]: event.target.value } as Partial<Escalation>)
            }
          />
        ) : (
          <input
            id={idAttr}
            className={`input${invalid ? " input-invalid" : ""}`}
            type={options.type ?? "text"}
            placeholder={options.placeholder}
            value={item[key]}
            onChange={(event) =>
              updateEscalation(index, { [key]: event.target.value } as Partial<Escalation>)
            }
          />
        )}
        {options.hint && <p className="field-hint">{options.hint}</p>}
      </div>
    );
  }

  function renderEscalationSection(): ReactNode {
    return (
      <section className="form-group" id="escalation-record" key="escalation-record">
        <h2 className="group-title">Section 11 · First-level action &amp; escalation record</h2>
        <p className="group-intro">{template.escalationGuidance.join(" ")}</p>

        {progress.notOk > 0 && inspection.escalations.length === 0 && (
          <div className="banner banner-warn">
            <div>
              <strong>{progress.notOk} item(s) are marked Not OK.</strong> Add a first-level action and
              escalation record for every abnormal finding before you submit.
            </div>
          </div>
        )}

        {inspection.escalations.map((item, index) => (
          <div className="card escalation-card" key={index}>
            <div className="escalation-head">
              <div>
                <h3>Escalation record {index + 1}</h3>
                <p className="muted">
                  Date / time / staff name: {inspection.date || "—"} {inspection.inspectionTime || "—"} ·{" "}
                  {inspection.staffName}
                </p>
              </div>
              <button
                type="button"
                className="btn btn-small btn-ghost-danger"
                onClick={() => removeEscalation(index)}
              >
                Remove record
              </button>
            </div>

            <div className="form-grid two">
              {renderEscalationField(index, "equipmentFault", "Equipment ID / fault / alarm code", {
                required: true,
                placeholder: "e.g. UPS B / alarm 042",
              })}
              {renderEscalationField(index, "notified", "Electrical Head / Operation Head notified (time / name / method) or reason not required", {
                required: true,
                placeholder: "e.g. 14:35 · A. Sharma · phone",
              })}
              {renderEscalationField(index, "initialReadings", "Initial readings and affected services", {
                textarea: true,
                required: true,
                spanTwo: true,
                placeholder: "Record the readings and affected equipment or services.",
              })}
              {renderEscalationField(index, "actionTaken", "First-level checks and action performed", {
                textarea: true,
                required: true,
                spanTwo: true,
                placeholder: "Record only actions that are permitted for your role and training.",
              })}
              {renderEscalationField(
                index,
                "authorization",
                "Electrical Head switching authorization (name / time / reference) and SOP, if applicable",
                { textarea: true, spanTwo: true, placeholder: "Name / time / reference and SOP. Leave blank if not applicable." },
              )}
              {renderEscalationField(index, "postReadings", "Readings after action / verification", {
                textarea: true,
                spanTwo: true,
                placeholder: "Readings and checks after the action.",
              })}

              <div>
                <label className="field-label" htmlFor={`escalation-${index}-result`}>
                  Result <span className="req">*</span>
                </label>
                <select
                  id={`escalation-${index}-result`}
                  className={`input${hasIssue(`escalations.${index}.result`) ? " input-invalid" : ""}`}
                  value={item.result}
                  onChange={(event) =>
                    updateEscalation(index, { result: event.target.value as EscalationResult })
                  }
                >
                  <option value="">Choose result…</option>
                  <option value="resolved">Resolved</option>
                  <option value="unresolved">Unresolved</option>
                  <option value="unsafe">Unsafe to attempt</option>
                </select>
              </div>

              {renderEscalationField(index, "supervisorVerification", "Staff signature / supervisor verification", {
                placeholder: "Supervisor verification note, if any",
              })}

              {item.result === "unresolved" && (
                <>
                  {renderEscalationField(index, "ticket", "Ticket / pending action", {
                    required: true,
                    placeholder: "Ticket number or pending action",
                  })}
                  {renderEscalationField(index, "owner", "Owner", {
                    required: true,
                    placeholder: "Responsible person",
                  })}
                  {renderEscalationField(index, "targetDate", "Target date", {
                    required: true,
                    type: "date",
                  })}
                </>
              )}
            </div>
          </div>
        ))}

        <div className="escalation-actions">
          <button type="button" className="btn btn-secondary" onClick={addEscalation}>
            + Add escalation record
          </button>
          {inspection.escalations.length === 0 && progress.notOk === 0 && (
            <p className="muted">
              No record is needed when all items are OK and there are no abnormal findings.
            </p>
          )}
        </div>
        <p className="approval-note">{template.approvalNote}</p>
      </section>
    );
  }

  return (
    <div className="form-page">
      <div className="page-head">
        <div>
          <Link to="/" className="back-link">
            ← Inspections
          </Link>
          <p className="eyebrow">
            Daily inspection · {inspection.templateRevision} {user.role !== "staff" ? "· verifier view" : ""}
          </p>
          <h1>Daily inspection record</h1>
          <p className="page-sub">
            {inspection.site || "Main Data Center"} · {inspection.date || "No date"} · Staff:{" "}
            {inspection.staffName}
          </p>
        </div>
        <div className="page-head-side">
          <StatusBadge status={inspection.status} />
        </div>
      </div>

      {inspection.status === "returned" && (
        <div className="banner banner-warn">
          <div>
            <strong>Returned for correction{inspection.returnedByName ? ` by ${inspection.returnedByName}` : ""}.</strong>{" "}
            {inspection.returnComment}
          </div>
        </div>
      )}

      {formError && (
        <>
          <ErrorBanner message={formError} />
          {issues.length > 0 && (
            <div className="card issue-card" role="alert">
              <ul>
                {issues.slice(0, 8).map((issue, index) => (
                  <li key={`${issue.field}-${index}`}>{issue.message}</li>
                ))}
              </ul>
              {issues.length > 8 && (
                <p className="muted">And {issues.length - 8} more. Fields with a red outline need attention.</p>
              )}
              {conflict && (
                <button
                  type="button"
                  className="btn btn-secondary btn-small"
                  onClick={() => window.location.reload()}
                >
                  Reload record
                </button>
              )}
            </div>
          )}
        </>
      )}

      <div className="form-toolbar card no-print">
        <div className="toolbar-progress">
          <div className="progress-track" aria-hidden="true">
            <span style={{ width: `${percent}%` }} />
          </div>
          <span className="progress-text">
            {progress.answered} / {progress.total} checklist items answered
          </span>
          {progress.notOk > 0 && <span className="pill pill-warn">{progress.notOk} Not OK</span>}
        </div>
        <div className="toolbar-buttons">
          <span className={`save-state${dirty ? " save-state-dirty" : ""}`}>
            {saving ? "Saving…" : dirty ? "Unsaved changes" : saveMessage || "No unsaved changes"}
          </span>
          <button type="button" className="btn btn-secondary" onClick={() => void saveDraft()} disabled={busy}>
            Save draft
          </button>
          <button type="button" className="btn btn-primary" onClick={() => void handleSubmit()} disabled={busy}>
            {submitting
              ? "Submitting…"
              : inspection.status === "returned"
                ? "Resubmit inspection"
                : "Submit inspection"}
          </button>
        </div>
      </div>

      <section className="form-group">
        <h2 className="group-title">Inspection details</h2>
        <div className="card section-card">
          <div className="section-head">
            <span className="section-number">ID</span>
            <h3>Shift and handover details</h3>
          </div>
          <div className="meta-grid header-grid">
            <div>
              <label className="field-label" htmlFor="inspection-date">
                Date <span className="req">*</span>
              </label>
              <input
                id="inspection-date"
                className={`input${hasIssue("date") ? " input-invalid" : ""}`}
                type="date"
                value={inspection.date}
                onChange={(event) => setHeader("date", event.target.value)}
              />
            </div>
            <div>
              <label className="field-label" htmlFor="inspection-shift">
                Shift <span className="req">*</span>
              </label>
              <input
                id="inspection-shift"
                className={`input${hasIssue("shift") ? " input-invalid" : ""}`}
                list="shift-options"
                placeholder="e.g. A, B, C, or Day"
                value={inspection.shift}
                onChange={(event) => setHeader("shift", event.target.value)}
              />
              <datalist id="shift-options">
                <option value="A" />
                <option value="B" />
                <option value="C" />
                <option value="Day" />
                <option value="Night" />
              </datalist>
            </div>
            <div>
              <label className="field-label" htmlFor="inspection-staff">
                Staff name
              </label>
              <input id="inspection-staff" className="input" value={inspection.staffName} readOnly disabled />
            </div>
            <div>
              <label className="field-label" htmlFor="inspection-time">
                Inspection time <span className="req">*</span>
              </label>
              <input
                id="inspection-time"
                className={`input${hasIssue("inspectionTime") ? " input-invalid" : ""}`}
                type="time"
                value={inspection.inspectionTime}
                onChange={(event) => setHeader("inspectionTime", event.target.value)}
              />
            </div>
            <div>
              <label className="field-label" htmlFor="inspection-site">
                DC / Site <span className="req">*</span>
              </label>
              <input
                id="inspection-site"
                className={`input${hasIssue("site") ? " input-invalid" : ""}`}
                value={inspection.site}
                onChange={(event) => setHeader("site", event.target.value)}
              />
            </div>
            <div>
              <label className="field-label" htmlFor="inspection-handover">
                Handover to <span className="req">*</span>
              </label>
              <input
                id="inspection-handover"
                className={`input${hasIssue("handedOverTo") ? " input-invalid" : ""}`}
                placeholder="Name, or N/A"
                value={inspection.handedOverTo}
                onChange={(event) => setHeader("handedOverTo", event.target.value)}
              />
            </div>
          </div>
        </div>
      </section>

      <div className="danger-banner">
        <strong>DANGER</strong>
        <span>{template.dangerNotice.replace(/^DANGER\s*—\s*/, "")}</span>
      </div>

      {groups.map(([group, sections]) => (
        <section className="form-group" key={group}>
          <h2 className="group-title">
            {group === "Troubleshooting reference" ? "Level 1 troubleshooting reference" : group}
          </h2>
          {sections.map((section) => (
            <Fragment key={section.id}>
              {renderSection(section)}
              {section.id === "s8" && renderCorrectiveAndSafety()}
            </Fragment>
          ))}
        </section>
      ))}

      {renderEscalationSection()}

      <div className="bottom-actions no-print">
        <Link to="/" className="btn btn-secondary">
          Back to inspections
        </Link>
        <div className="toolbar-buttons">
          <button type="button" className="btn btn-secondary" onClick={() => void saveDraft()} disabled={busy}>
            Save draft
          </button>
          <button type="button" className="btn btn-primary" onClick={() => void handleSubmit()} disabled={busy}>
            {submitting ? "Submitting…" : inspection.status === "returned" ? "Resubmit inspection" : "Submit inspection"}
          </button>
        </div>
      </div>
    </div>
  );
}
