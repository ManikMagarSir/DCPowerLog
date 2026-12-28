import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import { ApiError, api, buildUpdatePayload, errorDetails, errorMessage } from "../api";
import { useAuth } from "../auth";
import { CORRECTIVE_FIELDS, ESCALATION_LABELS, ESCALATION_RESULTS, SHIFT_OPTIONS } from "../constants";
import { groupSections, progressFor } from "../inspection";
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
import {
  DangerBanner,
  ErrorBanner,
  FullPageLoader,
  ReferenceTableView,
  SafetyRules,
  StatusBadge,
} from "../ui";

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

interface MetaControlProps {
  field: MetaField;
  value: string;
  invalid: boolean;
  error?: string;
  id?: string;
  ariaLabel?: string;
  onChange: (id: string, value: string) => void;
}

function fieldElementId(field: string): string {
  if (field.startsWith("answers.")) {
    const rest = field.slice("answers.".length);
    if (rest.endsWith(".remarks")) {
      return `remarks-${rest.slice(0, -".remarks".length)}`;
    }
    return `status-${rest}-ok`;
  }
  if (field.startsWith("meta.")) return `meta-${field.slice("meta.".length)}`;
  if (field.startsWith("dailyReadings.")) return `reading-${field.slice("dailyReadings.".length)}`;
  if (field.startsWith("correctiveActions.")) return `corrective-${field.slice("correctiveActions.".length)}`;
  if (field.startsWith("escalations.")) {
    const [, index, key] = field.split(".");
    return `escalation-${index}-${key}`;
  }
  if (field === "safetyAck") return "safety-ack";
  if (field === "inspectionTime") return "inspection-time";
  if (field === "date") return "inspection-date";
  if (field === "shift") return "inspection-shift";
  if (field === "site") return "inspection-site";
  if (field === "handedOverTo") return "inspection-handover";
  if (field === "escalations") return "add-escalation-button";
  return field;
}

function MetaControl({ field, value, invalid, error, id, ariaLabel, onChange }: MetaControlProps) {
  const className = `input input-sm${invalid ? " input-invalid" : ""}`;
  const controlId = id ?? `meta-${field.id}`;
  const errorId = `${controlId}-error`;
  const common = {
    id: controlId,
    name: field.id,
    className,
    value,
    autoComplete: "off",
    "aria-label": ariaLabel ?? field.label,
    "aria-invalid": invalid || undefined,
    "aria-describedby": error ? errorId : undefined,
  };
  if (field.kind === "select") {
    return (
      <>
        <select {...common} onChange={(event) => onChange(field.id, event.target.value)}>
          <option value="">Select…</option>
          {field.options.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
        {error && (
          <p className="field-error" id={errorId}>
            {error}
          </p>
        )}
      </>
    );
  }
  return (
    <>
      <input
        {...common}
        type={field.kind === "date" ? "date" : "text"}
        placeholder={field.placeholder}
        onChange={(event) => onChange(field.id, event.target.value)}
      />
      {error && (
        <p className="field-error" id={errorId}>
          {error}
        </p>
      )}
    </>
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
    const clickHandler = (event: MouseEvent) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }
      const anchor = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (!(anchor instanceof HTMLAnchorElement)) return;
      if (anchor.target === "_blank" || anchor.hasAttribute("download")) return;
      const url = new URL(anchor.href, window.location.href);
      if (url.origin !== window.location.origin) return;
      if (
        url.pathname === window.location.pathname &&
        url.search === window.location.search &&
        url.hash
      ) {
        return;
      }
      if (!window.confirm("You have unsaved changes. Leave this page without saving?")) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    window.addEventListener("beforeunload", handler);
    document.addEventListener("click", clickHandler, true);
    return () => {
      window.removeEventListener("beforeunload", handler);
      document.removeEventListener("click", clickHandler, true);
    };
  }, [dirty]);

  const issueFields = useMemo(() => new Set(issues.map((issue) => issue.field)), [issues]);
  const progress = useMemo(
    () =>
      templateState && inspectionState
        ? progressFor(templateState, inspectionState)
        : { answered: 0, total: 0, notOk: 0 },
    [templateState, inspectionState],
  );
  const groups = useMemo(
    () => (templateState ? groupSections(templateState) : []),
    [templateState],
  );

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
        <p className="page-sub">Go back to the inspection list and try again.</p>
        <Link to="/" className="btn btn-secondary">
          Back to Inspections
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
  const issueMessage = (field: string) => issues.find((issue) => issue.field === field)?.message;
  function focusFirstIssue(list: ValidationIssue[]) {
    const first = list[0];
    if (!first) return;
    const element = document.getElementById(fieldElementId(first.field));
    if (!(element instanceof HTMLElement)) return;
    element.focus({ preventScroll: true });
    element.scrollIntoView({ block: "center" });
  }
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
    if (!window.confirm(`Remove escalation record ${index + 1}? This cannot be undone.`)) return;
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
      const details = errorDetails(err);
      setIssues(details);
      setConflict(err instanceof ApiError && err.status === 409);
      setFormError(errorMessage(err));
      focusFirstIssue(details);
      return null;
    } finally {
      setSaving(false);
    }
  }

  async function handleSubmit() {
    if (busy) return;
    setSubmitting(true);
    try {
      const saved = await saveDraft();
      if (!saved) return;
      const response = await api.submitInspection(saved.id);
      setDirty(false);
      navigate(`/inspections/${response.inspection.id}`, { replace: true });
    } catch (err) {
      const details = errorDetails(err);
      setIssues(details);
      setConflict(err instanceof ApiError && err.status === 409);
      setFormError(errorMessage(err));
      focusFirstIssue(details);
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
          error={issueMessage(`meta.${field.id}`)}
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
                      error={issueMessage(`meta.${cell.id}`)}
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
                          name={`answer-${item.id}-reading`}
                          className="input input-sm"
                          type="text"
                          autoComplete="off"
                          value={answer.reading}
                          placeholder="Reading / status…"
                          aria-label={`Reading or status for item ${item.id}`}
                          onChange={(event) => setAnswer(item.id, { reading: event.target.value })}
                        />
                      </td>
                      <td className="center">
                        <label className="radio-target">
                          <input
                            id={`status-${item.id}-ok`}
                            type="radio"
                            className="radio"
                            name={`status-${item.id}`}
                            value="ok"
                            checked={answer.status === "ok"}
                            aria-invalid={missingStatus || undefined}
                            onChange={() => setAnswer(item.id, { status: "ok" })}
                          />
                          <span className="sr-only">OK for item {item.id}</span>
                        </label>
                      </td>
                      <td className="center">
                        <label className="radio-target">
                          <input
                            id={`status-${item.id}-not-ok`}
                            type="radio"
                            className="radio radio-bad"
                            name={`status-${item.id}`}
                            value="not_ok"
                            checked={answer.status === "not_ok"}
                            aria-invalid={missingStatus || undefined}
                            onChange={() => setAnswer(item.id, { status: "not_ok" })}
                          />
                          <span className="sr-only">Not OK for item {item.id}</span>
                        </label>
                      </td>
                      <td>
                        <textarea
                          id={`remarks-${item.id}`}
                          name={`answer-${item.id}-remarks`}
                          className={`input input-sm remarks-input${
                            (answer.status === "not_ok" && !answer.remarks.trim()) || missingRemark
                              ? " input-invalid"
                              : ""
                          }`}
                          rows={2}
                          autoComplete="off"
                          aria-invalid={missingRemark || undefined}
                          aria-describedby={
                            missingRemark || missingStatus ? `remarks-${item.id}-error` : undefined
                          }
                          value={answer.remarks}
                          placeholder={
                            answer.status === "not_ok"
                              ? "Required: remark or action…"
                              : "Remarks / action…"
                          }
                          aria-label={`Remarks or action for item ${item.id}`}
                          onChange={(event) => setAnswer(item.id, { remarks: event.target.value })}
                        />
                        {(missingRemark || missingStatus) && (
                          <p className="field-error" id={`remarks-${item.id}-error`}>
                            {missingRemark
                              ? issueMessage(`answers.${item.id}.remarks`)
                              : issueMessage(`answers.${item.id}`)}
                          </p>
                        )}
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
          <span className="details-hint">Open / Close Reference Table</span>
        </summary>
        <div className="details-body">
          <ReferenceTableView table={section.reference} />
        </div>
      </details>
    );
  }

  function renderSection(section: TemplateSection): ReactNode {
    if (section.kind === "reference") return renderReferenceSection(section);
    if (section.kind === "correctiveActions") return renderCorrectiveAndSafety();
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
                  <div className="reading-field">
                    <input
                      id={idAttr}
                      name={`reading-${item.id}`}
                      className={`input input-sm${invalid ? " input-invalid" : ""}`}
                      type="text"
                      autoComplete="off"
                      value={inspection.dailyReadings[item.id] ?? ""}
                      placeholder="Reading…"
                      aria-invalid={invalid || undefined}
                      aria-describedby={invalid ? `${idAttr}-error` : undefined}
                      onChange={(event) => setDaily(item.id, event.target.value)}
                    />
                    {invalid && (
                      <p className="field-error" id={`${idAttr}-error`}>
                        {issueMessage(`dailyReadings.${item.id}`)}
                      </p>
                    )}
                  </div>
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
      <section className="card section-card" id="corrective-safety" key="corrective-safety">
          <div className="section-head">
            <span className="section-number">CA</span>
            <h3>Corrective Actions &amp; Safety</h3>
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
                    name={field.key}
                    className={`input${invalid ? " input-invalid" : ""}`}
                    rows={3}
                    autoComplete="off"
                    placeholder={field.placeholder}
                    aria-invalid={invalid || undefined}
                    aria-describedby={invalid ? `${idAttr}-error` : undefined}
                    value={inspection.correctiveActions[field.key]}
                    onChange={(event) => setCorrective(field.key, event.target.value)}
                  />
                  {invalid && (
                    <p className="field-error" id={`${idAttr}-error`}>
                      {issueMessage(`correctiveActions.${field.key}`)}
                    </p>
                  )}
                </div>
              );
            })}
          </div>

          <h3 className="subhead">Safety Rules</h3>
          <SafetyRules rules={template.safetyRules} stop={template.safetyStop} />

          <label className={`ack-box${hasIssue("safetyAck") ? " ack-invalid" : ""}`}>
            <input
              id="safety-ack"
              name="safetyAck"
              type="checkbox"
              checked={inspection.safetyAck}
              aria-invalid={hasIssue("safetyAck") || undefined}
              aria-describedby={hasIssue("safetyAck") ? "safety-ack-error" : undefined}
              onChange={(event) =>
                patchInspection((current) => ({ ...current, safetyAck: event.target.checked }))
              }
            />
            <span>
              I have read and followed the safety rules. I confirm that the readings and actions in this
              inspection are correct. <span className="req">*</span>
            </span>
          </label>
          {hasIssue("safetyAck") && (
            <p className="field-error" id="safety-ack-error">
              {issueMessage("safetyAck")}
            </p>
          )}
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
            name={idAttr}
            className={`input${invalid ? " input-invalid" : ""}`}
            rows={2}
            autoComplete="off"
            placeholder={options.placeholder}
            aria-invalid={invalid || undefined}
            aria-describedby={invalid ? `${idAttr}-error` : undefined}
            value={item[key]}
            onChange={(event) =>
              updateEscalation(index, { [key]: event.target.value } as Partial<Escalation>)
            }
          />
        ) : (
          <input
            id={idAttr}
            name={idAttr}
            className={`input${invalid ? " input-invalid" : ""}`}
            type={options.type ?? "text"}
            autoComplete="off"
            placeholder={options.placeholder}
            aria-invalid={invalid || undefined}
            aria-describedby={invalid ? `${idAttr}-error` : undefined}
            value={item[key]}
            onChange={(event) =>
              updateEscalation(index, { [key]: event.target.value } as Partial<Escalation>)
            }
          />
        )}
        {invalid && (
          <p className="field-error" id={`${idAttr}-error`}>
            {issueMessage(`escalations.${index}.${key}`)}
          </p>
        )}
        {options.hint && <p className="field-hint">{options.hint}</p>}
      </div>
    );
  }

  function renderEscalationSection(): ReactNode {
    return (
      <section className="form-group" id="escalation-record" key="escalation-record">
        <h2 className="group-title">
          Section {template.escalationNumber} · {template.escalationTitle}
        </h2>
        <p className="group-intro">{template.escalationGuidance.join(" ")}</p>

        {progress.notOk > 0 && inspection.escalations.length === 0 && (
          <div className="banner banner-warn">
            <div>
              <strong>
                {progress.notOk} {progress.notOk === 1 ? "item is" : "items are"} marked Not OK.
              </strong>{" "}
              Add a first-level action and
              escalation record for every abnormal finding before you submit.
            </div>
          </div>
        )}

        {inspection.escalations.map((item, index) => (
          <div className="card escalation-card" key={index}>
            <div className="escalation-head">
              <div>
                <h3>Escalation Record {index + 1}</h3>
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
                Remove Record
              </button>
            </div>

            <div className="form-grid two">
              {renderEscalationField(index, "equipmentFault", ESCALATION_LABELS.equipmentFault, {
                required: true,
                placeholder: "e.g. UPS B / alarm 042…",
              })}
              {renderEscalationField(index, "notified", ESCALATION_LABELS.notified, {
                required: true,
                placeholder: "e.g. 14:35 · A. Sharma · phone…",
              })}
              {renderEscalationField(index, "initialReadings", ESCALATION_LABELS.initialReadings, {
                textarea: true,
                required: true,
                spanTwo: true,
                placeholder: "Record the readings and affected equipment or services…",
              })}
              {renderEscalationField(index, "actionTaken", ESCALATION_LABELS.actionTaken, {
                textarea: true,
                required: true,
                spanTwo: true,
                placeholder: "Record only actions that are permitted for your role and training…",
              })}
              {renderEscalationField(index, "authorization", ESCALATION_LABELS.authorization, {
                textarea: true,
                spanTwo: true,
                placeholder: "Name / time / reference and SOP. Leave blank if not applicable…",
              })}
              {renderEscalationField(index, "postReadings", ESCALATION_LABELS.postReadings, {
                textarea: true,
                spanTwo: true,
                placeholder: "Readings and checks after the action…",
              })}

              <div>
                <label className="field-label" htmlFor={`escalation-${index}-result`}>
                  Result <span className="req">*</span>
                </label>
                <select
                  id={`escalation-${index}-result`}
                  name={`escalation-${index}-result`}
                  className={`input${hasIssue(`escalations.${index}.result`) ? " input-invalid" : ""}`}
                  autoComplete="off"
                  aria-invalid={hasIssue(`escalations.${index}.result`) || undefined}
                  aria-describedby={
                    hasIssue(`escalations.${index}.result`)
                      ? `escalation-${index}-result-error`
                      : undefined
                  }
                  value={item.result}
                  onChange={(event) =>
                    updateEscalation(index, { result: event.target.value as EscalationResult })
                  }
                >
                  <option value="">Choose result…</option>
                  {ESCALATION_RESULTS.map((result) => (
                    <option key={result.value} value={result.value}>
                      {result.label}
                    </option>
                  ))}
                </select>
                {hasIssue(`escalations.${index}.result`) && (
                  <p className="field-error" id={`escalation-${index}-result-error`}>
                    {issueMessage(`escalations.${index}.result`)}
                  </p>
                )}
              </div>

              {renderEscalationField(
                index,
                "supervisorVerification",
                ESCALATION_LABELS.supervisorVerification,
                { placeholder: "Supervisor verification note, if any…" },
              )}

              {item.result === "unresolved" && (
                <>
                  {renderEscalationField(index, "ticket", ESCALATION_LABELS.ticket, {
                    required: true,
                    placeholder: "Ticket number or pending action…",
                  })}
                  {renderEscalationField(index, "owner", ESCALATION_LABELS.owner, {
                    required: true,
                    placeholder: "Responsible person…",
                  })}
                  {renderEscalationField(index, "targetDate", ESCALATION_LABELS.targetDate, {
                    required: true,
                    type: "date",
                  })}
                </>
              )}
            </div>
          </div>
        ))}

        <div className="escalation-actions">
          <button
            type="button"
            id="add-escalation-button"
            className="btn btn-secondary"
            onClick={addEscalation}
          >
            + Add Escalation Record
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

  function actionButtons(): ReactNode {
    return (
      <>
        <button type="button" className="btn btn-secondary" onClick={() => void saveDraft()} disabled={busy}>
          Save Draft
        </button>
        <button type="button" className="btn btn-primary" onClick={() => void handleSubmit()} disabled={busy}>
          {submitting
            ? "Submitting…"
            : inspection.status === "returned"
              ? "Resubmit Inspection"
              : "Submit Inspection"}
        </button>
      </>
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
          <h1>Daily Inspection Record</h1>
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
                  Reload Record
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
            {progress.answered} / {progress.total} checklist {progress.total === 1 ? "item" : "items"}{" "}
            answered
          </span>
          {progress.notOk > 0 && <span className="pill pill-warn">{progress.notOk} Not OK</span>}
        </div>
        <div className="toolbar-buttons">
          <span
            className={`save-state${dirty ? " save-state-dirty" : ""}`}
            role="status"
            aria-live="polite"
          >
            {saving ? "Saving…" : dirty ? "Unsaved changes" : saveMessage || "No unsaved changes"}
          </span>
          {actionButtons()}
        </div>
      </div>

      <section className="form-group">
        <h2 className="group-title">Inspection Details</h2>
        <div className="card section-card">
          <div className="section-head">
            <span className="section-number">ID</span>
            <h3>Shift and Handover Details</h3>
          </div>
          <div className="meta-grid header-grid">
            <div>
              <label className="field-label" htmlFor="inspection-date">
                Date <span className="req">*</span>
              </label>
              <input
                id="inspection-date"
                name="date"
                className={`input${hasIssue("date") ? " input-invalid" : ""}`}
                type="date"
                autoComplete="off"
                aria-invalid={hasIssue("date") || undefined}
                aria-describedby={hasIssue("date") ? "inspection-date-error" : undefined}
                value={inspection.date}
                onChange={(event) => setHeader("date", event.target.value)}
              />
              {hasIssue("date") && (
                <p className="field-error" id="inspection-date-error">
                  {issueMessage("date")}
                </p>
              )}
            </div>
            <div>
              <label className="field-label" htmlFor="inspection-shift">
                Shift <span className="req">*</span>
              </label>
              <input
                id="inspection-shift"
                name="shift"
                className={`input${hasIssue("shift") ? " input-invalid" : ""}`}
                autoComplete="off"
                list="shift-options"
                placeholder="e.g. A, B, C, or Day…"
                aria-invalid={hasIssue("shift") || undefined}
                aria-describedby={hasIssue("shift") ? "inspection-shift-error" : undefined}
                value={inspection.shift}
                onChange={(event) => setHeader("shift", event.target.value)}
              />
              {hasIssue("shift") && (
                <p className="field-error" id="inspection-shift-error">
                  {issueMessage("shift")}
                </p>
              )}
              <datalist id="shift-options">
                {SHIFT_OPTIONS.map((option) => (
                  <option key={option} value={option} />
                ))}
              </datalist>
            </div>
            <div>
              <label className="field-label" htmlFor="inspection-staff">
                Staff name
              </label>
              <input
                id="inspection-staff"
                name="staffName"
                className="input"
                value={inspection.staffName}
                readOnly
                disabled
              />
            </div>
            <div>
              <label className="field-label" htmlFor="inspection-time">
                Inspection time <span className="req">*</span>
              </label>
              <input
                id="inspection-time"
                name="inspectionTime"
                className={`input${hasIssue("inspectionTime") ? " input-invalid" : ""}`}
                type="time"
                autoComplete="off"
                aria-invalid={hasIssue("inspectionTime") || undefined}
                aria-describedby={hasIssue("inspectionTime") ? "inspection-time-error" : undefined}
                value={inspection.inspectionTime}
                onChange={(event) => setHeader("inspectionTime", event.target.value)}
              />
              {hasIssue("inspectionTime") && (
                <p className="field-error" id="inspection-time-error">
                  {issueMessage("inspectionTime")}
                </p>
              )}
            </div>
            <div>
              <label className="field-label" htmlFor="inspection-site">
                DC / Site <span className="req">*</span>
              </label>
              <input
                id="inspection-site"
                name="site"
                className={`input${hasIssue("site") ? " input-invalid" : ""}`}
                autoComplete="off"
                aria-invalid={hasIssue("site") || undefined}
                aria-describedby={hasIssue("site") ? "inspection-site-error" : undefined}
                value={inspection.site}
                onChange={(event) => setHeader("site", event.target.value)}
              />
              {hasIssue("site") && (
                <p className="field-error" id="inspection-site-error">
                  {issueMessage("site")}
                </p>
              )}
            </div>
            <div>
              <label className="field-label" htmlFor="inspection-handover">
                Handover to <span className="req">*</span>
              </label>
              <input
                id="inspection-handover"
                name="handedOverTo"
                className={`input${hasIssue("handedOverTo") ? " input-invalid" : ""}`}
                autoComplete="off"
                placeholder="Name, or N/A…"
                aria-invalid={hasIssue("handedOverTo") || undefined}
                aria-describedby={hasIssue("handedOverTo") ? "inspection-handover-error" : undefined}
                value={inspection.handedOverTo}
                onChange={(event) => setHeader("handedOverTo", event.target.value)}
              />
              {hasIssue("handedOverTo") && (
                <p className="field-error" id="inspection-handover-error">
                  {issueMessage("handedOverTo")}
                </p>
              )}
            </div>
          </div>
        </div>
      </section>

      <DangerBanner notice={template.dangerNotice} />

      {groups.map(([group, sections]) => (
        <section className="form-group" key={group}>
          <h2 className="group-title">{group}</h2>
          {sections.map((section) => renderSection(section))}
        </section>
      ))}

      {renderEscalationSection()}

      <div className="bottom-actions no-print">
        <Link to="/" className="btn btn-secondary">
          Back to Inspections
        </Link>
        <div className="toolbar-buttons">{actionButtons()}</div>
      </div>
    </div>
  );
}
