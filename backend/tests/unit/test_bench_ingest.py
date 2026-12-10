"""Pure parts of backend/scripts/bench_ingest.py: statistics, observation and batch building."""

import pytest

from app.fhir.schemas import Observation
from scripts import bench_ingest as bench


def test_percentile_is_nearest_rank() -> None:
    values = [5.0, 1.0, 4.0, 2.0, 3.0]
    assert bench.percentile(values, 50) == 3.0
    assert bench.percentile(values, 95) == 5.0
    assert bench.percentile(values, 100) == 5.0
    assert bench.percentile(values, 20) == 1.0
    assert bench.percentile(list(range(1, 101)), 95) == 95


@pytest.mark.parametrize(("values", "p"), [([], 50), ([1.0], 0), ([1.0], 101)])
def test_percentile_rejects_bad_input(values: list[float], p: float) -> None:
    with pytest.raises(ValueError):
        bench.percentile(values, p)


def test_summary_is_in_milliseconds() -> None:
    assert bench.summarize_ms([0.010, 0.020, 0.030, 0.040]) == {
        "count": 4,
        "p50_ms": 20.0,
        "p95_ms": 40.0,
        "max_ms": 40.0,
        "mean_ms": 25.0,
    }


def test_throughput() -> None:
    assert bench.throughput(1000, 2.0) == 500.0
    with pytest.raises(ValueError):
        bench.throughput(10, 0)


def test_batches_split_without_losing_or_repeating_items() -> None:
    parts = list(bench.batches(list(range(1201)), 500))
    assert [len(p) for p in parts] == [500, 500, 201]
    assert [x for p in parts for x in p] == list(range(1201))
    with pytest.raises(ValueError):
        list(bench.batches([1], 0))


def test_build_observations_gives_exactly_n_unique_ids_on_bench_patients() -> None:
    observations = bench.build_observations(1003, 7)
    assert len(observations) == 1003
    assert len({o["id"] for o in observations}) == 1003
    patients = {o["subject"]["reference"].removeprefix("Patient/") for o in observations}
    assert patients == {f"bench-{i:04d}" for i in range(1, 8)}
    assert bench.build_observations(1003, 7) == observations  # deterministic
    with pytest.raises(ValueError):
        bench.build_observations(0, 1)


def test_every_observation_passes_the_api_validation() -> None:
    for body in bench.build_observations(50, 2):
        Observation.model_validate(body)


def test_markdown_states_the_idempotency_result_and_the_limits() -> None:
    latency = {"p50_ms": 1.0, "p95_ms": 2.0, "max_ms": 3.0}
    passes = {"requests": 2, "observations_per_second": 100.0, "latency": latency}
    report = {
        "date": "2026-12-10T00:00:00+00:00",
        "settings": {"api_url": "http://x", "n": 10, "patients": 1, "batch_size": 5},
        "machine": {"os": "TestOS", "note": "a note"},
        "ingest": {**passes, "created": 10, "duplicates": 0},
        "resend": {**passes, "created": 0, "duplicates": 10, "all_duplicates": True},
        "alerts_opened": 0,
        "reads": [{"request": "GET /api/v1/patients", "size": "1 patients", "latency": latency}],
    }
    text = bench.markdown(report)
    assert "every re-sent observation was reported as a duplicate" in text
    assert "not the\nserver's maximum" in text
    assert "| first send | 10 created, 0 duplicates | 100.0 | 1.0 ms | 2.0 ms | 3.0 ms |" in text
    assert "- os: TestOS" in text
    assert "NOT every" in bench.markdown(
        {**report, "resend": {**report["resend"], "all_duplicates": False}}
    )
