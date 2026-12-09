import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { ApiError, getScore, listAlerts, listObservations } from "../api/client";
import type { Alert, FhirObservation, Score } from "../api/types";
import { PatientDetailPage } from "./PatientDetailPage";

vi.mock("../api/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../api/client")>();
  return { ...actual, getScore: vi.fn(), listObservations: vi.fn(), listAlerts: vi.fn() };
});

// Charts need a real browser layout (sizes); they are covered by lib/fhir tests instead.
vi.mock("../components/VitalChart", async () => {
  const { createElement } = await import("react");
  return {
    VitalChart: ({ chart }: { chart: { title: string } }) => createElement("h3", null, chart.title),
  };
});

const mockedScore = vi.mocked(getScore);
const mockedObservations = vi.mocked(listObservations);
const mockedAlerts = vi.mocked(listAlerts);

const score: Score = {
  patient_id: "syn-004",
  total: 8,
  level: "high",
  complete: false,
  as_of: "2026-12-01T12:00:00Z",
  components: [
    { key: "heart_rate", name: "Heart rate", status: "scored", value: 120, points: 2, observed_at: "2026-12-01T12:00:00Z" },
    { key: "temperature", name: "Body temperature", status: "missing", value: null, points: null, observed_at: null },
  ],
};
const reading: FhirObservation = {
  resourceType: "Observation",
  id: "o1",
  status: "final",
  code: { coding: [{ system: "http://loinc.org", code: "8867-4" }] },
  subject: { reference: "Patient/syn-004" },
  effectiveDateTime: "2026-12-01T12:00:00Z",
  valueQuantity: { value: 120, unit: "beats/minute", system: "http://unitsofmeasure.org", code: "/min" },
};
const alert: Alert = {
  id: 14, patient_id: "syn-004", level: "high", score: 8, status: "open",
  created_at: "2026-12-09T20:41:41Z", triggered_at: "2026-12-01T02:00:00Z", acknowledged_at: null,
};

function renderPage() {
  return render(
    <MemoryRouter initialEntries={["/patients/syn-004"]}>
      <Routes>
        <Route path="/patients/:patientId" element={<PatientDetailPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.resetAllMocks();
});

describe("PatientDetailPage", () => {
  it("shows the score gauge and the latest-vitals tiles with a trend", async () => {
    const earlier: FhirObservation = {
      ...reading,
      id: "o0",
      effectiveDateTime: "2026-12-01T10:00:00Z",
      valueQuantity: { ...reading.valueQuantity!, value: 100 },
    };
    mockedScore.mockResolvedValue(score);
    mockedObservations.mockResolvedValue({ items: [reading, earlier], total: 2, limit: 500, offset: 0 });
    mockedAlerts.mockResolvedValue({ items: [alert], total: 1, limit: 100, offset: 0 });
    renderPage();

    expect(
      await screen.findByRole("img", { name: "Score 8 out of a possible 15. Risk level: High." }),
    ).toBeInTheDocument();
    expect(screen.getByText(/1 of 2 vitals scored/)).toBeInTheDocument();
    expect(await screen.findByRole("heading", { name: "Latest vitals" })).toBeInTheDocument();
    expect(screen.getByText(/up from 100 \/min/)).toBeInTheDocument();
    expect(screen.getByText(/newest reading$/)).toBeInTheDocument();
  });

  it("shows skeleton loaders with screen-reader text while loading", () => {
    mockedScore.mockReturnValue(new Promise(() => {}));
    mockedObservations.mockReturnValue(new Promise(() => {}));
    mockedAlerts.mockReturnValue(new Promise(() => {}));
    renderPage();
    const statuses = screen.getAllByRole("status").map((s) => s.textContent);
    expect(statuses).toEqual(["Loading score…", "Loading readings…", "Loading alerts…"]);
  });

  it("shows the score breakdown, the charts and the alert history", async () => {
    mockedScore.mockResolvedValue(score);
    mockedObservations.mockResolvedValue({ items: [reading], total: 1, limit: 500, offset: 0 });
    mockedAlerts.mockResolvedValue({ items: [alert], total: 1, limit: 100, offset: 0 });
    renderPage();

    expect(await screen.findByRole("heading", { name: /current score/i })).toBeInTheDocument();
    expect(screen.getByText("Heart rate", { selector: "th" })).toBeInTheDocument();
    expect(screen.getByText(/missing, not scored/i)).toBeInTheDocument();
    expect(screen.getByRole("note")).toHaveTextContent(/underestimate risk/i);
    expect(await screen.findByRole("heading", { name: "Blood pressure" })).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: /acknowledge high alert 14/i })).toBeInTheDocument();
  });

  it("asks the API for the patient in the URL", async () => {
    mockedScore.mockResolvedValue(score);
    mockedObservations.mockResolvedValue({ items: [], total: 0, limit: 500, offset: 0 });
    mockedAlerts.mockResolvedValue({ items: [], total: 0, limit: 100, offset: 0 });
    renderPage();
    await screen.findByRole("heading", { name: /current score/i });
    expect(mockedScore).toHaveBeenCalledWith("syn-004", expect.any(AbortSignal));
  });

  it("shows an empty state when the patient has no readings", async () => {
    mockedScore.mockResolvedValue(score);
    mockedObservations.mockResolvedValue({ items: [], total: 0, limit: 500, offset: 0 });
    mockedAlerts.mockResolvedValue({ items: [], total: 0, limit: 100, offset: 0 });
    renderPage();
    expect(await screen.findByText(/no readings for this patient/i)).toBeInTheDocument();
    expect(await screen.findByText(/no alerts for this patient/i)).toBeInTheDocument();
  });

  it("shows the server's message when the patient is not found", async () => {
    const notFound = new ApiError("Patient 'syn-004' not found", 404);
    mockedScore.mockRejectedValue(notFound);
    mockedObservations.mockRejectedValue(notFound);
    mockedAlerts.mockResolvedValue({ items: [], total: 0, limit: 100, offset: 0 });
    renderPage();
    const alerts = await screen.findAllByRole("alert");
    expect(alerts[0]).toHaveTextContent("Patient 'syn-004' not found");
  });
});
