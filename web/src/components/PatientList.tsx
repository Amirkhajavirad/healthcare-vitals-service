import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import type { PatientSummary } from "../api/types";
import { formatTime } from "../lib/format";
import { DEFAULT_SORT, describeSort, type SortKey, type SortState } from "../lib/patients";
import { RiskBadge } from "./RiskBadge";

const COLUMNS: { key: SortKey; label: string }[] = [
  { key: "id", label: "Patient" },
  { key: "risk", label: "Risk" },
  { key: "total", label: "Score" },
  { key: "open_alerts", label: "Open alerts" },
  { key: "as_of", label: "Latest reading" },
];

interface Props {
  /** Rows, rendered in the order given (sorting is done by the caller). */
  patients: PatientSummary[];
  /** The order the rows are in; used for the caption and the column header state. */
  sort?: SortState;
  /** When given, column headers become buttons that ask for a new sort. */
  onSort?: (key: SortKey) => void;
  /** Rows that just changed (live mode): briefly highlighted and tagged "updated". */
  changedIds?: ReadonlySet<string>;
}

function SortHeader({ column, sort, onSort }: { column: (typeof COLUMNS)[number]; sort: SortState; onSort?: (key: SortKey) => void }) {
  const active = sort.key === column.key;
  const ariaSort = active ? (sort.direction === "asc" ? "ascending" : "descending") : "none";
  if (!onSort) {
    return <th scope="col">{column.label}</th>;
  }
  return (
    <th scope="col" aria-sort={ariaSort}>
      <button type="button" className="sort-button" onClick={() => onSort(column.key)}>
        {column.label}
        <span aria-hidden="true" className="sort-icon">
          {active ? (sort.direction === "asc" ? "↑" : "↓") : "↕"}
        </span>
      </button>
    </th>
  );
}

/** True while the element is wider inside than it is shown, i.e. it scrolls sideways. */
function useScrollsSideways<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [scrolls, setScrolls] = useState(false);
  useEffect(() => {
    const element = ref.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    const check = () => setScrolls(element.scrollWidth > element.clientWidth + 1);
    const observer = new ResizeObserver(check);
    observer.observe(element);
    if (element.firstElementChild) observer.observe(element.firstElementChild);
    check();
    return () => observer.disconnect();
  }, []);
  return [ref, scrolls] as const;
}

export function PatientList({ patients, sort = DEFAULT_SORT, onSort, changedIds }: Props) {
  const [wrapRef, scrolls] = useScrollsSideways<HTMLDivElement>();
  return (
    <div className="card table-card">
      {scrolls && (
        <p className="scroll-hint" id="patient-table-hint">
          <span aria-hidden="true">↔</span> Scroll sideways to see all columns
        </p>
      )}
      {/* When the table is wider than the screen, the wrapper scrolls; it is then focusable so
          keyboard users can scroll it with the arrow keys. */}
      <div
        ref={wrapRef}
        className={`table-wrap${scrolls ? " scrolls-x" : ""}`}
        role="region"
        aria-label="Patient table"
        aria-describedby={scrolls ? "patient-table-hint" : undefined}
        tabIndex={scrolls ? 0 : undefined}
      >
        <table className="patient-table">
          <caption>{describeSort(sort)}</caption>
          <thead>
            <tr>
              {COLUMNS.map((column) => (
                <SortHeader key={column.key} column={column} sort={sort} onSort={onSort} />
              ))}
            </tr>
          </thead>
          <tbody>
            {patients.map((patient) => (
              <tr key={patient.id} className={changedIds?.has(patient.id) ? "row-changed" : undefined}>
                <th scope="row">
                  <Link className="patient-link" to={`/patients/${encodeURIComponent(patient.id)}`}>
                    {patient.id}
                  </Link>
                  {changedIds?.has(patient.id) && <span className="changed-tag"> updated</span>}
                </th>
                <td>
                  <RiskBadge level={patient.level} />
                </td>
                <td className="tabular">
                  {patient.total}
                  {!patient.complete && (
                    <span
                      className="note"
                      title="Some vitals are missing or too old to count, so this score may underestimate risk."
                    >
                      {" "}
                      (incomplete)
                    </span>
                  )}
                </td>
                <td className="tabular">{patient.open_alerts}</td>
                <td className="tabular">{patient.as_of ? formatTime(patient.as_of) : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
