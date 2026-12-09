import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { ApiError, getScore, getScoreHistory, getScoringConfig, listAlerts, listObservations } from "../api/client";
import type { Alert, FhirObservation, Score, ScoreHistory, ScoringConfig } from "../api/types";
import { LiveProvider, LiveToggle } from "../components/Live";
import { PatientDetailPage } from "./PatientDetailPage";

vi.mock("../api/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../api/client")>();
  return {
    ...actual,
    getScore: vi.fn(),
    getScoreHistory: vi.fn(),
    getScoringConfig: vi.fn(),
    listObservations: vi.fn(),
    listAlerts: vi.fn(),
  };
});

// Charts need a real browser layout (sizes); they are covered by lib/fhir tests instead.
vi.mock("../components/VitalChart", async () => {
  const { createElement } = await import("react");
  return {
    VitalChart: ({ chart, scoring }: { chart: { id: string; title: string }; scoring: { key: string } | null }) =>
      createElement(
        "div",
        null,
        createElement("h3", null, chart.title),
        createElement("p", null, scoring ? `bands for ${scoring.key}` : `no bands for ${chart.id}`),
      ),
  };
});

const mockedScore = vi.mocked(getScore);
const mockedObservations = vi.mocked(listObservations);
const mockedAlerts = vi.mocked(listAlerts);
const mockedHistory = vi.mocked(getScoreHistory);
const mockedScoring = vi.mocked(getScoringConfig);

// Made-up scoring config (one vital only): the page must pass on whatever the API returns.
const scoringConfig: ScoringConfig = {
  vitals: [
    {
      key: "heart_rate", name: "Heart rate", code: "8867-4", scored_component: null, unit: "/min",
      bands: [{ lower: null, upper: 100, points: 0 }, { lower: 100, upper: null, points: 2 }],
    },
  ],
  thresholds: { medium_min: 5, high_min: 7 },
  max_total: 20,
  max_reading_age_seconds: 3600,
  alert_levels: ["medium", "high"],
};

// max_total deliberately differs from the real config: the gauge must use the API's value.
const history: ScoreHistory = {
  patient_id: "syn-004",
  thresholds: { medium_min: 5, high_min: 7 },
  max_total: 20,
  total_points: 1,
  limit: 500,
  points: [{ time: "2026-12-01T12:00:00Z", total: 8, level: "high", complete: false }],
};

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
  mockedHistory.mockResolvedValue(history);
  mockedScoring.mockResolvedValue(scoringConfig);
});

describe("PatientDetailPage", () => {
  it("passes each chart the bands of its vital from the scoring config", async () => {
    mockedScore.mockResolvedValue(score);
    mockedObservations.mockResolvedValue({ items: [reading], total: 1, limit: 500, offset: 0 });
    mockedAlerts.mockResolvedValue({ items: [], total: 0, limit: 100, offset: 0 });
    renderPage();
    expect(await screen.findByText("bands for heart_rate")).toBeInTheDocument();
    expect(screen.getByText("no bands for temperature")).toBeInTheDocument(); // not in this config
    expect(screen.queryByText(/score bands are not shown/i)).not.toBeInTheDocument();
  });

  it("still draws the charts, without bands and with a note, when the scoring config fails", async () => {
    mockedScoring.mockRejectedValue(new ApiError("Request failed with status 500", 500));
    mockedScore.mockResolvedValue(score);
    mockedObservations.mockResolvedValue({ items: [reading], total: 1, limit: 500, offset: 0 });
    mockedAlerts.mockResolvedValue({ items: [], total: 0, limit: 100, offset: 0 });
    renderPage();
    expect(await screen.findByText(/score bands are not shown/i)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Heart rate" })).toBeInTheDocument();
    expect(screen.getByText("no bands for heart_rate")).toBeInTheDocument();
  });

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
      await screen.findByRole("img", { name: "Score 8 out of a possible 20. Risk level: High." }),
    ).toBeInTheDocument();
    expect(screen.getByText(/1 of 2 vitals scored/)).toBeInTheDocument();
    expect(await screen.findByRole("heading", { name: "Latest vitals" })).toBeInTheDocument();
    expect(screen.getByText(/up from 100 \/min/)).toBeInTheDocument();
    expect(screen.getByText(/newest reading$/)).toBeInTheDocument();
  });

  it("shows the score over time and asks the API for this patient's history", async () => {
    mockedScore.mockResolvedValue(score);
    mockedObservations.mockResolvedValue({ items: [], total: 0, limit: 500, offset: 0 });
    mockedAlerts.mockResolvedValue({ items: [alert], total: 1, limit: 100, offset: 0 });
    renderPage();
    expect(await screen.findByRole("heading", { name: "Score over time" })).toBeInTheDocument();
    expect(await screen.findByRole("region", { name: "Score history data table" })).toBeInTheDocument();
    expect(mockedHistory).toHaveBeenCalledWith("syn-004", expect.any(AbortSignal));
  });

  it("still shows the score when the history fails, with a gauge that has no maximum", async () => {
    mockedHistory.mockRejectedValue(new ApiError("Cannot reach the server. Is the API running?", 0));
    mockedScore.mockResolvedValue(score);
    mockedObservations.mockResolvedValue({ items: [], total: 0, limit: 500, offset: 0 });
    mockedAlerts.mockResolvedValue({ items: [], total: 0, limit: 100, offset: 0 });
    renderPage();
    expect(await screen.findByRole("img", { name: "Score 8. Risk level: High." })).toBeInTheDocument();
    expect(await screen.findByRole("alert")).toHaveTextContent(/cannot reach the server/i);
  });

  it("shows skeleton loaders with screen-reader text while loading", () => {
    mockedHistory.mockReturnValue(new Promise(() => {}));
    mockedScore.mockReturnValue(new Promise(() => {}));
    mockedObservations.mockReturnValue(new Promise(() => {}));
    mockedAlerts.mockReturnValue(new Promise(() => {}));
    renderPage();
    const statuses = screen.getAllByRole("status").map((s) => s.textContent);
    expect(statuses).toEqual(["Loading score…", "Loading score history…", "Loading readings…", "Loading alerts…"]);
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

describe("PatientDetailPage in live mode", () => {
  afterEach(() => vi.useRealTimers());

  it("refreshes score, history, readings and alerts every 5 seconds and shows when", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-09T12:00:00Z"));
    mockedScore.mockResolvedValue(score);
    mockedObservations.mockResolvedValue({ items: [reading], total: 1, limit: 500, offset: 0 });
    mockedAlerts.mockResolvedValue({ items: [], total: 0, limit: 100, offset: 0 });
    render(
      <MemoryRouter initialEntries={["/patients/syn-004"]}>
        <LiveProvider>
          <LiveToggle />
          <Routes>
            <Route path="/patients/:patientId" element={<PatientDetailPage />} />
          </Routes>
        </LiveProvider>
      </MemoryRouter>,
    );
    const step = async (ms: number) => {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(ms);
      });
    };
    await step(0);
    fireEvent.click(screen.getByRole("button", { name: "Live updates" }));
    await step(0);
    const before = [mockedScore, mockedHistory, mockedObservations, mockedAlerts].map((m) => m.mock.calls.length);
    await step(5000);
    const after = [mockedScore, mockedHistory, mockedObservations, mockedAlerts].map((m) => m.mock.calls.length);
    expect(after).toEqual(before.map((n) => n + 1));
    expect(screen.getByText("Last fetched 12:00:05 UTC")).toBeInTheDocument();
  });
});
