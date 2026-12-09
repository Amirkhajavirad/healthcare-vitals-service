import type { Alert, FhirObservation, Page, PatientSummary, Score, ScoreHistory, ScoringConfig } from "./types";

// In development Vite proxies /api to the backend; in Docker nginx does.
const BASE_URL: string = import.meta.env.VITE_API_BASE_URL ?? "/api/v1";

/** Any failure to get a usable answer from the API. status 0 = server unreachable. */
export class ApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

/** The backend sends `detail` as a string (404/409) or a list of {loc, msg} (422). */
function describeDetail(detail: unknown): string | null {
  if (typeof detail === "string") {
    return detail;
  }
  if (Array.isArray(detail)) {
    const parts = detail.map((item: unknown) => {
      if (typeof item === "object" && item !== null && "msg" in item) {
        const { msg, loc } = item as { msg: unknown; loc?: unknown };
        const where = Array.isArray(loc) ? `${loc.join(".")}: ` : "";
        return `${where}${String(msg)}`;
      }
      return String(item);
    });
    return parts.join("; ");
  }
  return null;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${BASE_URL}${path}`, init);
  } catch (error) {
    // A cancelled request is not a failure: let the caller ignore it.
    if (error instanceof DOMException && error.name === "AbortError") {
      throw error;
    }
    throw new ApiError("Cannot reach the server. Is the API running?", 0);
  }

  if (!response.ok) {
    let message = `Request failed with status ${response.status}`;
    try {
      const body: unknown = await response.json();
      if (typeof body === "object" && body !== null && "detail" in body) {
        message = describeDetail((body as { detail: unknown }).detail) ?? message;
      }
    } catch {
      // The error body was not JSON (e.g. an HTML error page): keep the generic message.
    }
    throw new ApiError(message, response.status);
  }
  return (await response.json()) as T;
}

const enc = encodeURIComponent;

export function listPatients(signal?: AbortSignal): Promise<Page<PatientSummary>> {
  return request("/patients?limit=500", { signal });
}

export function getScore(patientId: string, signal?: AbortSignal): Promise<Score> {
  return request(`/patients/${enc(patientId)}/score`, { signal });
}

export function getScoreHistory(patientId: string, signal?: AbortSignal): Promise<ScoreHistory> {
  return request(`/patients/${enc(patientId)}/score-history?limit=500`, { signal });
}

export function getScoringConfig(signal?: AbortSignal): Promise<ScoringConfig> {
  return request("/scoring/config", { signal });
}

export function listObservations(
  patientId: string,
  signal?: AbortSignal,
): Promise<Page<FhirObservation>> {
  return request(`/patients/${enc(patientId)}/observations?limit=500`, { signal });
}

export function listAlerts(patientId: string, signal?: AbortSignal): Promise<Page<Alert>> {
  return request(`/alerts?patient_id=${enc(patientId)}&limit=100`, { signal });
}

export function acknowledgeAlert(alertId: number): Promise<Alert> {
  return request(`/alerts/${alertId}/acknowledge`, { method: "POST" });
}
