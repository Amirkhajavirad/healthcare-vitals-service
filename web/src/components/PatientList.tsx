import { Link } from "react-router-dom";
import type { PatientSummary } from "../api/types";
import { formatTime } from "../lib/format";
import { RiskBadge } from "./RiskBadge";

export function PatientList({ patients }: { patients: PatientSummary[] }) {
  return (
    <div className="table-wrap">
      <table>
        <caption>Patients sorted by current risk (highest first)</caption>
        <thead>
          <tr>
            <th scope="col">Patient</th>
            <th scope="col">Risk</th>
            <th scope="col">Score</th>
            <th scope="col">Open alerts</th>
            <th scope="col">Latest reading</th>
          </tr>
        </thead>
        <tbody>
          {patients.map((patient) => (
            <tr key={patient.id}>
              <th scope="row">
                <Link to={`/patients/${encodeURIComponent(patient.id)}`}>{patient.id}</Link>
              </th>
              <td>
                <RiskBadge level={patient.level} />
              </td>
              <td>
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
              <td>{patient.open_alerts}</td>
              <td>{patient.as_of ? formatTime(patient.as_of) : "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
