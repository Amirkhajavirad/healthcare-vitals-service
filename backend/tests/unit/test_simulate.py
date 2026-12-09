"""Tests for the live replay simulator (app/simulate.py).

The pure part (which observations come next) is tested with plain values. The HTTP part
is tested against a small fake API server from the standard library, so the real urllib
code runs without needing the real API or a database.
"""

import json
import threading
from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from itertools import islice
from typing import Any

import pytest

from app.fhir.schemas import MAX_CLOCK_SKEW, Observation
from app.seed_data import DEFAULT_END, STEP_HOURS, generate_series
from app.simulate import (
    ApiClient,
    SimulatorError,
    chunks,
    expected_observation,
    main,
    next_steps,
    run,
    too_far_ahead,
)

STEP = timedelta(hours=STEP_HOURS)


# ---------- pure part ----------


def test_continuation_starts_one_step_after_the_seeded_series() -> None:
    steps = list(islice(next_steps(3, seed=42), 3))
    assert [s.time for s in steps] == [
        DEFAULT_END + STEP,
        DEFAULT_END + 2 * STEP,
        DEFAULT_END + 3 * STEP,
    ]
    assert all(len(s.observations) == 3 * 5 for s in steps)  # 3 patients x 5 vitals


def test_continuation_is_deterministic_per_seed() -> None:
    first = [s.observations for s in islice(next_steps(4, seed=42), 5)]
    again = [s.observations for s in islice(next_steps(4, seed=42), 5)]
    other = [s.observations for s in islice(next_steps(4, seed=7), 5)]
    assert first == again
    assert first != other


def test_continuation_ids_are_new_and_unique() -> None:
    seeded = {obs["id"] for step in generate_series(4, 42) for obs in step}
    continued = [obs["id"] for s in islice(next_steps(4, seed=42), 10) for obs in s.observations]
    assert len(continued) == len(set(continued))
    assert seeded.isdisjoint(continued)


def test_continued_observations_pass_the_api_validation() -> None:
    for step in islice(next_steps(4, seed=42), 3):
        for raw in step.observations:
            Observation.model_validate(raw)


def test_after_a_demo_seed_the_replay_sends_the_held_back_steps_first() -> None:
    from app.seed_data import demo_series

    demo = demo_series(3, 42)
    full = generate_series(3, 42)
    newest_stored = datetime.fromisoformat(demo[-1][0]["effectiveDateTime"].replace("Z", "+00:00"))
    replay = list(islice(next_steps(3, seed=42, after=newest_stored), 13))
    assert [s.observations for s in replay[:12]] == full[len(demo) :]  # the held-back 24 hours
    assert replay[12].time == DEFAULT_END + STEP  # then the usual continuation


def test_steps_at_or_before_the_stored_newest_reading_are_skipped() -> None:
    (step,) = islice(next_steps(2, seed=42, after=DEFAULT_END + 2 * STEP), 1)
    assert step.time == DEFAULT_END + 3 * STEP


def test_too_far_ahead_uses_the_api_clock_skew_rule() -> None:
    now = datetime(2026, 12, 9, 12, 0, tzinfo=UTC)
    assert not too_far_ahead(now, now)
    assert not too_far_ahead(now + MAX_CLOCK_SKEW, now)
    assert too_far_ahead(now + MAX_CLOCK_SKEW + timedelta(seconds=1), now)


def last_seeded_observation(seed: int = 42, hours: int = 48) -> dict[str, Any]:
    """The first patient's first observation at the END of the seeded series."""
    return generate_series(1, seed, hours)[-1][0]


def test_expected_observation_matches_the_stored_timeline() -> None:
    stored = last_seeded_observation()
    assert expected_observation(42, 48, stored) == stored
    continued = next(islice(next_steps(1, seed=42), 2, None)).observations[3]
    assert expected_observation(42, 48, continued) == continued


def test_expected_observation_differs_for_another_seed_or_hours() -> None:
    stored = last_seeded_observation()
    assert expected_observation(7, 48, stored) != stored
    assert expected_observation(42, 24, stored) != stored


def test_expected_observation_is_none_off_the_timeline() -> None:
    stored = dict(last_seeded_observation(), effectiveDateTime="2026-12-01T13:00:00Z")
    assert expected_observation(42, 48, stored) is None  # between two steps
    early = dict(last_seeded_observation(), effectiveDateTime="2020-01-01T00:00:00Z")
    assert expected_observation(42, 48, early) is None  # before the series starts
    unknown_id = dict(last_seeded_observation(), id="someone-else")
    assert expected_observation(42, 48, unknown_id) is None


def test_chunks_split_by_size() -> None:
    items = [{"i": i} for i in range(5)]
    assert [len(c) for c in chunks(items, 2)] == [2, 2, 1]


# ---------- fake API server ----------


class FakeApi:
    """Records POSTed batches; answers the 'newest observation' query."""

    def __init__(self) -> None:
        self.latest: dict[str, Any] | None = last_seeded_observation()
        self.batches: list[list[dict[str, Any]]] = []
        self.post_status = 200
        self.post_error: Any = None


def make_handler(api: FakeApi) -> type[BaseHTTPRequestHandler]:
    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *args: object) -> None:  # keep test output quiet
            pass

        def _send(self, status: int, body: Any) -> None:
            data = json.dumps(body).encode()
            self.send_response(status)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def do_GET(self) -> None:
            if not self.path.startswith("/api/v1/patients/syn-001/observations"):
                self._send(404, {"detail": "not found"})
            elif api.latest is None:
                self._send(404, {"detail": "Patient 'syn-001' not found"})
            else:
                self._send(200, {"items": [api.latest], "total": 1})

        def do_POST(self) -> None:
            assert self.path == "/api/v1/observations/batch"
            body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
            if api.post_status != 200:
                self._send(api.post_status, {"detail": api.post_error})
                return
            api.batches.append(body["observations"])
            self._send(200, {"created": len(body["observations"]), "duplicates": 0, "results": []})

    return Handler


@pytest.fixture
def fake_api() -> Iterator[tuple[FakeApi, str]]:
    api = FakeApi()
    server = ThreadingHTTPServer(("127.0.0.1", 0), make_handler(api))
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        yield api, f"http://127.0.0.1:{server.server_address[1]}"
    finally:
        server.shutdown()
        server.server_close()


FAR_FUTURE_NOW = datetime(2030, 1, 1, tzinfo=UTC)  # the timeline never catches up in these tests


def run_quietly(client: ApiClient, **kwargs: Any) -> tuple[int, list[str], list[float]]:
    logs: list[str] = []
    sleeps: list[float] = []
    options: dict[str, Any] = {
        "now": lambda: FAR_FUTURE_NOW,
        "sleep": sleeps.append,
        "log": logs.append,
    }
    options.update(kwargs)
    code = run(client, **options)
    return code, logs, sleeps


# ---------- HTTP part and the loop ----------


def test_sends_the_requested_number_of_steps_one_batch_each(fake_api: tuple[FakeApi, str]) -> None:
    api, url = fake_api
    code, logs, sleeps = run_quietly(ApiClient(url), n_patients=3, seed=42, interval=2.5, steps=3)
    assert code == 0
    assert len(api.batches) == 3
    times = [batch[0]["effectiveDateTime"] for batch in api.batches]
    assert times == ["2026-12-01T14:00:00Z", "2026-12-01T16:00:00Z", "2026-12-01T18:00:00Z"]
    assert all(len(batch) == 15 for batch in api.batches)
    assert sleeps == [2.5, 2.5]  # waits BETWEEN steps only
    assert "15 created" in logs[-1]


def test_resumes_after_the_newest_stored_reading(fake_api: tuple[FakeApi, str]) -> None:
    api, url = fake_api
    # three steps were already sent earlier: the newest stored reading is at 18:00
    api.latest = list(islice(next_steps(1, seed=42), 3))[-1].observations[0]
    run_quietly(ApiClient(url), n_patients=2, seed=42, steps=1)
    assert api.batches[0][0]["effectiveDateTime"] == "2026-12-01T20:00:00Z"


@pytest.mark.parametrize(("seed", "hours"), [(7, 48), (42, 24)])
def test_refuses_to_continue_a_timeline_seeded_with_other_arguments(
    fake_api: tuple[FakeApi, str], seed: int, hours: int
) -> None:
    api, url = fake_api  # the stored data comes from --seed 42 --hours 48
    code, logs, _ = run_quietly(ApiClient(url), n_patients=2, seed=seed, hours=hours, steps=1)
    assert code == 1
    assert "is not what" in logs[0] and "--reset" in logs[0]
    assert api.batches == []


def test_stops_cleanly_when_the_next_step_would_be_in_the_future(
    fake_api: tuple[FakeApi, str],
) -> None:
    api, url = fake_api
    now = DEFAULT_END + 3 * STEP  # steps 1..3 are allowed, step 4 is 2 hours ahead of "now"
    code, logs, _ = run_quietly(ApiClient(url), n_patients=2, seed=42, now=lambda: now)
    assert code == 0
    assert len(api.batches) == 3
    assert "Stopping" in logs[-1] and "in the future" in logs[-1] and "--reset" in logs[-1]


def test_asks_to_seed_first_when_the_patient_does_not_exist(fake_api: tuple[FakeApi, str]) -> None:
    api, url = fake_api
    api.latest = None
    code, logs, _ = run_quietly(ApiClient(url), n_patients=20, seed=42)
    assert code == 1
    assert "python -m app.seed --patients 20 --seed 42" in logs[0]
    assert api.batches == []


def test_splits_large_steps_into_batches_within_the_api_limit(
    fake_api: tuple[FakeApi, str],
) -> None:
    api, url = fake_api
    run_quietly(ApiClient(url, batch_size=4), n_patients=2, seed=42, steps=1)  # 10 observations
    assert [len(batch) for batch in api.batches] == [4, 4, 2]


def test_a_rejected_batch_becomes_a_clear_error(fake_api: tuple[FakeApi, str]) -> None:
    api, url = fake_api
    api.post_status = 422
    api.post_error = [{"loc": ["body"], "msg": "Value error, effectiveDateTime is in the future"}]
    with pytest.raises(
        SimulatorError, match="HTTP 422: Value error, effectiveDateTime is in the future"
    ):
        run_quietly(ApiClient(url), n_patients=1, seed=42, steps=1)


def test_an_unreachable_api_becomes_a_clear_error() -> None:
    client = ApiClient("http://127.0.0.1:9", timeout=2)  # port 9 (discard): nothing listens
    with pytest.raises(SimulatorError, match="Cannot reach the API"):
        client.latest_observation("syn-001")


def test_main_prints_errors_and_returns_1(
    fake_api: tuple[FakeApi, str], capsys: pytest.CaptureFixture[str]
) -> None:
    api, url = fake_api
    api.post_status = 409
    api.post_error = "Observation 'syn-001-hr-025' already exists with different content"
    code = main(["--api-url", url, "--patients", "1", "--steps", "1", "--interval", "0.01"])
    out = capsys.readouterr().out
    assert code == 1
    assert "Error: HTTP 409" in out
    assert "same --seed and --hours" in out


def test_main_stops_quietly_on_ctrl_c(
    fake_api: tuple[FakeApi, str],
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
) -> None:
    api, url = fake_api

    def interrupt(_: float) -> None:
        raise KeyboardInterrupt

    monkeypatch.setattr("app.simulate.time.sleep", interrupt)
    code = main(["--api-url", url, "--patients", "1", "--interval", "0.01"])
    assert code == 0
    assert "Stopped by user." in capsys.readouterr().out
    assert len(api.batches) == 1  # the first step went out before the (interrupted) wait


def test_main_reports_a_bad_hours_value(
    fake_api: tuple[FakeApi, str], capsys: pytest.CaptureFixture[str]
) -> None:
    _, url = fake_api
    assert main(["--api-url", url, "--hours", "1", "--steps", "1"]) == 1
    assert "hours must be at least" in capsys.readouterr().out


@pytest.mark.parametrize("bad", [["--interval", "0"], ["--steps", "0"], ["--patients", "-1"]])
def test_main_rejects_invalid_options(bad: list[str]) -> None:
    with pytest.raises(SystemExit):
        main(bad)
