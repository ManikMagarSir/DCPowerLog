import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { api, errorMessage } from "../api";
import { useAuth } from "../auth";
import { STATUSES } from "../constants";
import type { InspectionSummary } from "../types";
import { ErrorBanner, FullPageLoader, StatusBadge, formatDateTime } from "../ui";

interface Filters {
  status: string;
  from: string;
  to: string;
  q: string;
  mine: boolean;
}

const EMPTY_FILTERS: Filters = { status: "", from: "", to: "", q: "", mine: false };

function filtersFromParams(params: URLSearchParams): Filters {
  return {
    status: params.get("status") ?? "",
    from: params.get("from") ?? "",
    to: params.get("to") ?? "",
    q: params.get("q") ?? "",
    mine: params.get("mine") === "true",
  };
}

export default function InspectionListPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const urlKey = searchParams.toString();
  const initialFilters = useMemo(() => filtersFromParams(new URLSearchParams(urlKey)), [urlKey]);

  const [draftFilters, setDraftFilters] = useState<Filters>(initialFilters);
  const [filters, setFilters] = useState<Filters>(initialFilters);
  const [inspections, setInspections] = useState<InspectionSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    setDraftFilters(initialFilters);
    setFilters(initialFilters);
  }, [initialFilters]);

  const load = useCallback(async (current: Filters) => {
    setLoading(true);
    setError("");
    try {
      const response = await api.listInspections({
        status: current.status || undefined,
        from: current.from || undefined,
        to: current.to || undefined,
        q: current.q.trim() || undefined,
        mine: current.mine || undefined,
      });
      setInspections(response.inspections);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(filters);
  }, [filters, load]);

  function writeFiltersToUrl(next: Filters) {
    const params = new URLSearchParams();
    if (next.status) params.set("status", next.status);
    if (next.from) params.set("from", next.from);
    if (next.to) params.set("to", next.to);
    if (next.q) params.set("q", next.q);
    if (next.mine) params.set("mine", "true");
    setSearchParams(params, { replace: true });
  }

  function handleApply(event: FormEvent) {
    event.preventDefault();
    const next = { ...draftFilters, q: draftFilters.q.trim() };
    setFilters(next);
    writeFiltersToUrl(next);
  }

  function handleClear() {
    setDraftFilters(EMPTY_FILTERS);
    setFilters(EMPTY_FILTERS);
    setSearchParams(new URLSearchParams(), { replace: true });
  }

  const hasFilters = Boolean(filters.status || filters.from || filters.to || filters.q || filters.mine);
  const isAdmin = user?.role === "admin";
  const heading = filters.mine ? "My Inspections" : isAdmin ? "All Inspections" : "Inspection Log";
  const subtitle = filters.mine
    ? "Records you started for the Main Data Center. Open one to continue a draft, fix a returned record, or view sign-off."
    : "Main Data Center daily checklist records. Open a record to view, print, verify, or edit a draft.";

  return (
    <div>
      <div className="page-head">
        <div>
          <p className="eyebrow">{filters.mine ? "Personal records" : "Controlled site records"}</p>
          <h1>{heading}</h1>
          <p className="page-sub">{subtitle}</p>
        </div>
        <Link to="/inspections/new" className="btn btn-primary">
          <span aria-hidden="true">+</span> New Inspection
        </Link>
      </div>

      <form className="card filter-bar" onSubmit={handleApply}>
        <div className="filter-field filter-search">
          <label className="field-label" htmlFor="filter-q">
            Search
          </label>
          <input
            id="filter-q"
            name="q"
            className="input"
            type="search"
            autoComplete="off"
            spellCheck={false}
            placeholder="Staff name, email, site, or shift…"
            value={draftFilters.q}
            onChange={(event) => setDraftFilters({ ...draftFilters, q: event.target.value })}
          />
        </div>
        <div className="filter-field">
          <label className="field-label" htmlFor="filter-status">
            Status
          </label>
          <select
            id="filter-status"
            name="status"
            className="input"
            autoComplete="off"
            value={draftFilters.status}
            onChange={(event) => setDraftFilters({ ...draftFilters, status: event.target.value })}
          >
            <option value="">All statuses</option>
            {STATUSES.map((status) => (
              <option key={status.value} value={status.value}>
                {status.label}
              </option>
            ))}
          </select>
        </div>
        <div className="filter-field">
          <label className="field-label" htmlFor="filter-from">
            From date
          </label>
          <input
            id="filter-from"
            name="from"
            className="input"
            type="date"
            value={draftFilters.from}
            onChange={(event) => setDraftFilters({ ...draftFilters, from: event.target.value })}
          />
        </div>
        <div className="filter-field">
          <label className="field-label" htmlFor="filter-to">
            To date
          </label>
          <input
            id="filter-to"
            name="to"
            className="input"
            type="date"
            value={draftFilters.to}
            onChange={(event) => setDraftFilters({ ...draftFilters, to: event.target.value })}
          />
        </div>
        <div className="filter-actions">
          <label className="filter-check">
            <input
              type="checkbox"
              name="mine"
              checked={draftFilters.mine}
              onChange={(event) => setDraftFilters({ ...draftFilters, mine: event.target.checked })}
            />
            <span>Only my records</span>
          </label>
          <button type="submit" className="btn btn-secondary">
            Apply
          </button>
          {hasFilters && (
            <button type="button" className="btn btn-link" onClick={handleClear}>
              Clear
            </button>
          )}
        </div>
      </form>

      {error && <ErrorBanner message={error} />}

      <div className="card list-card">
        <div className="list-card-head">
          <span>
            {loading ? "Loading records…" : `${inspections.length} ${inspections.length === 1 ? "record" : "records"}`}
            {hasFilters ? " match your filters" : ""}
          </span>
          <button type="button" className="btn btn-small btn-secondary" onClick={() => void load(filters)} disabled={loading}>
            Refresh
          </button>
        </div>

        {loading ? (
          <FullPageLoader label="Loading inspections…" />
        ) : inspections.length === 0 ? (
          <div className="empty-state">
            <div className="empty-icon" aria-hidden="true">
              ▤
            </div>
            <h3>{hasFilters ? "No Inspections Match These Filters." : "No Inspections Yet."}</h3>
            <p>
              {hasFilters
                ? "Clear the filters or try a different date range."
                : "Start the first daily inspection record for the Main Data Center."}
            </p>
            {!hasFilters && (
              <Link to="/inspections/new" className="btn btn-primary">
                Start an Inspection
              </Link>
            )}
          </div>
        ) : (
          <div className="table-wrap">
            <table className="data-table records-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Shift</th>
                  <th>Site</th>
                  <th>Staff</th>
                  <th>Status</th>
                  <th>Checklist</th>
                  <th>Updated</th>
                  <th aria-label="Open" />
                </tr>
              </thead>
              <tbody>
                {inspections.map((inspection) => (
                  <tr
                    key={inspection.id}
                    className="clickable-row"
                    role="link"
                    tabIndex={0}
                    aria-label={`Open inspection for ${inspection.date || "this record"}`}
                    onClick={() => navigate(`/inspections/${inspection.id}`)}
                    onKeyDown={(event) => {
                      if (event.target !== event.currentTarget) return;
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        navigate(`/inspections/${inspection.id}`);
                      }
                    }}
                  >
                    <td>
                      <Link
                        to={`/inspections/${inspection.id}`}
                        className="row-link"
                        onClick={(event) => event.stopPropagation()}
                        onKeyDown={(event) => event.stopPropagation()}
                      >
                        {inspection.date || "No date"}
                      </Link>
                    </td>
                    <td>{inspection.shift || "—"}</td>
                    <td>{inspection.site || "—"}</td>
                    <td>
                      <div className="cell-main">{inspection.staffName}</div>
                      <div className="cell-sub">{inspection.staffEmail}</div>
                    </td>
                    <td>
                      <StatusBadge status={inspection.status} />
                    </td>
                    <td>
                      <div className="cell-main">
                        {inspection.answeredCount} {inspection.answeredCount === 1 ? "item" : "items"} answered
                      </div>
                      {inspection.notOkCount > 0 && (
                        <div className="cell-sub cell-warn">{inspection.notOkCount} Not OK</div>
                      )}
                    </td>
                    <td className="cell-nowrap">{formatDateTime(inspection.updatedAt)}</td>
                    <td className="cell-arrow" aria-hidden="true">
                      →
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
