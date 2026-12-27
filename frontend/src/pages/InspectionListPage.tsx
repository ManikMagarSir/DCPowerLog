import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api, errorMessage } from "../api";
import type { InspectionSummary } from "../types";
import { ErrorBanner, FullPageLoader, StatusBadge, formatDateTime } from "../ui";

interface Filters {
  status: string;
  from: string;
  to: string;
  q: string;
}

const EMPTY_FILTERS: Filters = { status: "", from: "", to: "", q: "" };

export default function InspectionListPage() {
  const navigate = useNavigate();
  const [draftFilters, setDraftFilters] = useState<Filters>(EMPTY_FILTERS);
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS);
  const [inspections, setInspections] = useState<InspectionSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async (current: Filters) => {
    setLoading(true);
    setError("");
    try {
      const response = await api.listInspections({
        status: current.status || undefined,
        from: current.from || undefined,
        to: current.to || undefined,
        q: current.q.trim() || undefined,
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

  function handleApply(event: FormEvent) {
    event.preventDefault();
    setFilters({ ...draftFilters, q: draftFilters.q.trim() });
  }

  function handleClear() {
    setDraftFilters(EMPTY_FILTERS);
    setFilters(EMPTY_FILTERS);
  }

  const hasFilters = Boolean(filters.status || filters.from || filters.to || filters.q);

  return (
    <div>
      <div className="page-head">
        <div>
          <p className="eyebrow">Controlled site records</p>
          <h1>Daily inspections</h1>
          <p className="page-sub">
            Main Data Center daily checklist records. Open a record to view, print, verify, or edit a draft.
          </p>
        </div>
        <Link to="/inspections/new" className="btn btn-primary">
          <span aria-hidden="true">+</span> New inspection
        </Link>
      </div>

      <form className="card filter-bar" onSubmit={handleApply}>
        <div className="filter-field filter-search">
          <label className="field-label" htmlFor="filter-q">
            Search
          </label>
          <input
            id="filter-q"
            className="input"
            type="search"
            placeholder="Staff name, email, site, or shift"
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
            className="input"
            value={draftFilters.status}
            onChange={(event) => setDraftFilters({ ...draftFilters, status: event.target.value })}
          >
            <option value="">All statuses</option>
            <option value="draft">Draft</option>
            <option value="submitted">Submitted</option>
            <option value="verified">Verified</option>
            <option value="returned">Returned</option>
          </select>
        </div>
        <div className="filter-field">
          <label className="field-label" htmlFor="filter-from">
            From date
          </label>
          <input
            id="filter-from"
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
            className="input"
            type="date"
            value={draftFilters.to}
            onChange={(event) => setDraftFilters({ ...draftFilters, to: event.target.value })}
          />
        </div>
        <div className="filter-actions">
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
            <h3>{hasFilters ? "No inspections match these filters." : "No inspections yet."}</h3>
            <p>
              {hasFilters
                ? "Clear the filters or try a different date range."
                : "Start the first daily inspection record for the Main Data Center."}
            </p>
            {!hasFilters && (
              <Link to="/inspections/new" className="btn btn-primary">
                Start an inspection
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
                    onClick={() => navigate(`/inspections/${inspection.id}`)}
                  >
                    <td>
                      <Link
                        to={`/inspections/${inspection.id}`}
                        className="row-link"
                        onClick={(event) => event.stopPropagation()}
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
                      <div className="cell-main">{inspection.answeredCount} items answered</div>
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
