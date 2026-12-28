import { Link } from "react-router-dom";
import { statusLabel } from "./constants";
import type { InspectionStatus, InspectionSummary, ReferenceTable } from "./types";

export function TimesGlobalLogo({ dark = false }: { dark?: boolean }) {
  return (
    <img
      className="times-logo"
      src={dark ? "/brand/times-global-logo-dark.webp" : "/brand/times-global-logo-light.webp"}
      alt="Times Global"
      width={246}
      height={88}
      decoding="async"
    />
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
      </div>
    </Link>
  );
}
