"""The benchmark's observations go through the real API: accepted, idempotent, and scored 0
(so a benchmark run opens no alerts). Thresholds stay in config.py; this asks the API."""

from fastapi.testclient import TestClient

from scripts import bench_ingest as bench


def test_benchmark_batches_are_created_then_reported_as_duplicates(client: TestClient) -> None:
    observations = bench.build_observations(60, 3)  # 4 time steps for 3 patients
    statuses = []
    for _ in range(2):
        for batch in bench.batches(observations, 25):
            response = client.post("/api/v1/observations/batch", json={"observations": batch})
            assert response.status_code == 200, response.text
            statuses.append((response.json()["created"], response.json()["duplicates"]))
    assert statuses == [(25, 0), (25, 0), (10, 0), (0, 25), (0, 25), (0, 10)]


def test_benchmark_patients_score_zero_and_open_no_alerts(client: TestClient) -> None:
    client.post(
        "/api/v1/observations/batch", json={"observations": bench.build_observations(60, 3)}
    )
    for index in range(3):
        score = client.get(f"/api/v1/patients/{bench.bench_patient_id(index)}/score").json()
        assert (score["total"], score["level"], score["complete"]) == (0, "low", True)
    assert client.get("/api/v1/alerts").json()["total"] == 0
