"""Demo seed + live replay, end to end on a real PostgreSQL database.

The simulator's real HTTP client (urllib requests) is pointed at the app through a small
opener that hands each request to FastAPI's TestClient, so no server process is needed.
"""

import email.message
import io
import urllib.error
import urllib.parse
import urllib.request
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text
from sqlalchemy.orm import Session

from app import seed
from app.db import engine
from app.seed import seed_database
from app.seed_data import DEMO_HOLD_BACK_HOURS, STEP_HOURS
from app.simulate import ApiClient, run

N_PATIENTS = 4  # one of each profile, plus a second stable one (syn-004 deteriorates)
HELD_BACK_STEPS = DEMO_HOLD_BACK_HOURS // STEP_HOURS


class _Response:
    def __init__(self, body: bytes) -> None:
        self._body = body

    def read(self) -> bytes:
        return self._body

    def __enter__(self) -> "_Response":
        return self

    def __exit__(self, *args: object) -> None:
        return None


def opener_for(client: TestClient) -> Any:
    def open_request(request: urllib.request.Request, timeout: float | None = None) -> _Response:
        url = urllib.parse.urlsplit(request.full_url)
        path = url.path + (f"?{url.query}" if url.query else "")
        data = request.data if isinstance(request.data, bytes) else None
        response = client.request(
            request.get_method(), path, content=data, headers=dict(request.header_items())
        )
        if response.status_code >= 400:
            raise urllib.error.HTTPError(
                request.full_url,
                response.status_code,
                response.reason_phrase,
                email.message.Message(),
                io.BytesIO(response.content),
            )
        return _Response(response.content)

    return open_request


def snapshot() -> dict[str, list[Any]]:
    """Everything stored, except wall-clock columns (created_at, acknowledged_at)."""
    with engine.connect() as conn:
        return {
            "patients": conn.execute(text("SELECT id FROM patients ORDER BY id")).all(),
            "observations": conn.execute(
                text(
                    "SELECT id, patient_id, code, effective_at, value, unit, systolic, diastolic, "
                    "resource, content_hash FROM observations ORDER BY id"
                )
            ).all(),
            "alerts": conn.execute(
                text(
                    "SELECT id, patient_id, level, score, status, triggered_at FROM alerts "
                    "ORDER BY id"
                )
            ).all(),
        }


def wipe() -> None:
    with engine.begin() as conn:
        conn.execute(text("TRUNCATE alerts, observations, patients RESTART IDENTITY CASCADE"))


def replay(client: TestClient, steps: int) -> None:
    api = ApiClient("http://testserver", opener=opener_for(client))
    code = run(api, N_PATIENTS, seed=42, interval=0, steps=steps, sleep=lambda _: None, log=print)
    assert code == 0


def test_demo_seed_then_full_replay_equals_a_default_seed(client: TestClient) -> None:
    with Session(engine) as session:
        seed_database(session, N_PATIENTS, seed=42)
    default_state = snapshot()

    wipe()
    with Session(engine) as session:
        seed_database(session, N_PATIENTS, seed=42, demo=True)
    replay(client, steps=HELD_BACK_STEPS)

    assert snapshot() == default_state


def test_alerts_open_during_the_demo_replay(client: TestClient) -> None:
    with Session(engine) as session:
        summary = seed_database(session, N_PATIENTS, seed=42, demo=True)
    assert summary.alerts == 0  # nobody has crossed a threshold when the demo starts

    replay(client, steps=HELD_BACK_STEPS)

    alerts = client.get("/api/v1/alerts", params={"patient_id": "syn-004"}).json()["items"]
    assert {a["level"] for a in alerts} == {"medium", "high"}
    # every alert was triggered by a replayed step, i.e. after the demo seed's last reading
    assert all(a["triggered_at"] > "2026-11-30T12:00:00Z" for a in alerts)


def test_demo_with_too_few_hours_is_refused_before_touching_the_database(
    capsys: pytest.CaptureFixture[str],
) -> None:
    with Session(engine) as session:
        seed_database(session, 1, seed=42)
    before = snapshot()

    with pytest.raises(SystemExit) as exit_info:
        seed.main(["--demo", "--hours", "24", "--reset"])
    assert exit_info.value.code == 2
    assert "--demo needs --hours greater than 24 (got 24)" in capsys.readouterr().err
    assert snapshot() == before  # --reset did not run


def test_demo_seed_command_prints_the_replay_command(capsys: pytest.CaptureFixture[str]) -> None:
    assert seed.main(["--demo", "--patients", "2", "--seed", "42", "--hours", "48"]) == 0
    out = capsys.readouterr().out
    assert "the last 24 hours were held back" in out
    assert "python -m app.simulate --patients 2 --seed 42 --hours 48" in out
