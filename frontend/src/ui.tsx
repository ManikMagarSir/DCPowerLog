import { Link } from "react-router-dom";
import { statusLabel } from "./constants";
import type { InspectionStatus, InspectionSummary, ReferenceTable } from "./types";

export function BrandMark({ large = false }: { large?: boolean }) {
  const size = large ? 28 : 24;
  return (
    <div className={`brand-mark${large ? " brand-mark-large" : ""}`} aria-hidden="true">
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
        <path d="M13.2 2.5 4.8 13.4h5.4l-1.3 8.1 8.3-11h-5.3z" fill="currentColor" />
      </svg>
    </div>
  );
}

export function DangerBanner({ notice, className = "danger-banner" }: { notice: string; className?: string }) {
  return (
    <div className={className}>
      <strong>DANGER</strong>
      <span>{notice.replace(/^DANGER\s*—\s*/, "")}</span>
    </div>
  );
}

export function SafetyRules({
  rules,
  stop,
  compact = false,
}: {
  rules: string[];
  stop: string;
  compact?: boolean;
}) {
  return (
    <>
      <ul className={`safety-list${compact ? " compact" : ""}`}>
        {rules.map((rule, index) => (
          <li key={index}>{rule}</li>
        ))}
      </ul>
      <p className="stop-note">{stop}</p>
    </>
  );
}

export function StatusBadge({ status }: { status: InspectionStatus }) {
  return <span className={`badge badge-${status}`}>{statusLabel(status)}</span>;
}

export function formatDateTime(value?: string | null): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

export function todayLocalDate(): string {
  const now = new Date();
  const offset = now.getTimezoneOffset();
  return new Date(now.getTime() - offset * 60_000).toISOString().slice(0, 10);
}

export function currentLocalTime(): string {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
}

export function ReferenceTableView({ table }: { table: ReferenceTable }) {
  return (
    <div className="ref-block">
      <div className="table-wrap">
        <table className="ref-table">
          <thead>
            <tr>
              {table.columns.map((column) => (
                <th key={column}>{column}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {table.rows.map((row, rowIndex) => (
              <tr key={rowIndex}>
                {row.map((cell, cellIndex) => (
                  <td key={cellIndex} className={cellIndex === 0 ? "ref-fault" : undefined}>
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {table.note && <p className="ref-note">{table.note}</p>}
    </div>
  );
}

export function FullPageLoader({ label = "Loading…" }: { label?: string }) {
  return (
    <div className="page-loader" role="status">
      <span className="spinner" aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}

export function ErrorBanner({ message }: { message: string }) {
  return (
    <div className="banner banner-error" role="alert">
      {message}
    </div>
  );
}

export type StatTone = "default" | "accent" | "dark";

export function StatCard({
  label,
  value,
  hint,
  marker,
  tone = "default",
}: {
  label: string;
  value: number | string;
  hint?: string;
  marker: string;
  tone?: StatTone;
}) {
  return (
    <div className={`stat-card stat-card-${tone}`}>
      <span className="stat-marker" aria-hidden="true">
        {marker}
      </span>
      <div className="stat-body">
        <div className="stat-label">{label}</div>
        <div className="stat-value">{value}</div>
        {hint && <div className="stat-hint">{hint}</div>}
      </div>
    </div>
  );
}

export function InspectionRow({ item, showStaff = false }: { item: InspectionSummary; showStaff?: boolean }) {
  return (
    <Link to={`/inspections/${item.id}`} className="dash-record">
      <div className="dash-record-main">
        <div className="dash-record-title">
          {item.date || "No date"}
          <span className="dash-record-shift">{item.shift || "—"}</span>
        </div>
        <div className="dash-record-meta">
          {showStaff && `${item.staffName} · `}
          {item.site || "Main Data Center"} · {item.answeredCount} answered
          {item.notOkCount > 0 && ` · ${item.notOkCount} Not OK`}
        </div>
      </div>
      <div className="dash-record-side">
        <StatusBadge status={item.status} />
        <span className="dash-record-arrow" aria-hidden="true">
          →
        </span>
      </div>
    </Link>
  );
}
