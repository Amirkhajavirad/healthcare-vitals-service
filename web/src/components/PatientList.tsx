import { Link } from "react-router-dom";
import type { PatientSummary } from "../api/types";
import { formatTime } from "../lib/format";
import { DEFAULT_SORT, describeSort, type SortKey, type SortState } from "../lib/patients";
import { RiskBadge } from "./RiskBadge";
import { ScrollRegion } from "./ScrollRegion";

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

export function PatientList({ patients, sort = DEFAULT_SORT, onSort, changedIds }: Props) {
  return (
    <div className="card table-card">
      <ScrollRegion label="Patient table">
        <table className="table-nowrap">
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
      </ScrollRegion>
    </div>
  );
}
