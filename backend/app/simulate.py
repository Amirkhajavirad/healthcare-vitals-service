"""Live replay: keep sending the NEXT synthetic time step through the public HTTP API.

!!! SYNTHETIC DATA ONLY. This replays generated numbers; it is not connected to any device. !!!

Run it after seeding, with the same --patients, --seed and --hours as the seed run:

    python -m app.simulate --patients 20 --seed 42 --interval 3

After a demo seed (python -m app.seed --demo), the first ticks send the held-back end of
the same trajectory, so the deterioration happens during the demo. Nothing reacts or
predicts: the steps are pre-generated and released one per tick.

Every tick it POSTs the next 2-hour step for all patients to /api/v1/observations/batch,
exactly like any other client would. The API then scores the new readings and raises
alerts as usual; the dashboard picks the changes up by polling.

It resumes after the newest reading already stored for the first patient, so stopping and
starting again does not resend old steps. The synthetic timeline runs faster than the
clock, so it eventually reaches "now"; the API rejects readings more than a few minutes in
the future, so the simulator stops cleanly at that point (re-seed with --reset to replay).

Only the standard library (urllib) is used for HTTP: no extra runtime dependency.
"""

import argparse
import json
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from collections.abc import Callable, Iterator
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any, Protocol

from app.fhir.schemas import MAX_CLOCK_SKEW
from app.seed_data import DEFAULT_END, full_series, patient_id, patient_steps
from app.settings import settings

DEFAULT_API_URL = "http://localhost:8000"
API_PREFIX = "/api/v1"


class SimulatorError(Exception):
    """A problem the user can act on (API unreachable, data rejected, ...)."""


# ---------- pure part: what to send next ----------


@dataclass(frozen=True)
class Step:
    time: datetime
    observations: list[dict[str, Any]]


def _parse_time(text: str) -> datetime:
    return datetime.fromisoformat(text.replace("Z", "+00:00")).astimezone(UTC)


def next_steps(
    n_patients: int,
    seed: int,
    hours: int = 48,
    after: datetime | None = None,
    end: datetime = DEFAULT_END,
) -> Iterator[Step]:
    """The steps after `after` (the newest stored reading), from the same trajectory as the
    seed. With after=None, the steps after a full default seed (`end`)."""
    start_after = end if after is None else after
    for observations in full_series(n_patients, seed, hours, end):
        when = _parse_time(observations[0]["effectiveDateTime"])
        if when > start_after:
            yield Step(when, observations)


def expected_observation(
    seed: int, hours: int, stored: dict[str, Any], end: datetime = DEFAULT_END
) -> dict[str, Any] | None:
    """What this --seed/--hours generates for the FIRST patient under the stored observation's
    id and time, or None if it generates nothing there. Used to check that the simulator
    continues the timeline that is really in the database."""
    when = _parse_time(stored["effectiveDateTime"])
    for step in patient_steps(0, seed, hours, end):
        step_time = _parse_time(step[0]["effectiveDateTime"])
        if step_time > when:
            return None
        if step_time == when:
            return next((obs for obs in step if obs["id"] == stored.get("id")), None)
    return None  # pragma: no cover - patient_steps never ends


def too_far_ahead(when: datetime, now: datetime) -> bool:
    """True if the API would reject a reading at `when` as being in the future."""
    return when > now + MAX_CLOCK_SKEW


def chunks(items: list[dict[str, Any]], size: int) -> Iterator[list[dict[str, Any]]]:
    for start in range(0, len(items), size):
        yield items[start : start + size]


# ---------- HTTP part ----------


class _Response(Protocol):
    def read(self) -> bytes: ...
    def __enter__(self) -> "_Response": ...
    def __exit__(self, *args: object) -> None: ...


Opener = Callable[..., _Response]


def _describe_http_error(error: urllib.error.HTTPError) -> str:
    try:
        detail = json.loads(error.read() or b"null").get("detail")
    except (ValueError, AttributeError):
        detail = None
    if isinstance(detail, list):
        detail = "; ".join(str(item.get("msg", item)) for item in detail if isinstance(item, dict))
    return f"HTTP {error.code}: {detail or error.reason}"


class ApiClient:
    """A tiny JSON client for the two endpoints the simulator needs."""

    def __init__(
        self,
        base_url: str = DEFAULT_API_URL,
        opener: Opener = urllib.request.urlopen,
        timeout: float = 10.0,
        batch_size: int = settings.max_batch_size,
    ) -> None:
        self.base_url = base_url.rstrip("/")
        self._open = opener
        self._timeout = timeout
        self._batch_size = batch_size

    def _request(self, method: str, path: str, body: Any = None) -> Any:
        data = None if body is None else json.dumps(body).encode()
        request = urllib.request.Request(
            f"{self.base_url}{API_PREFIX}{path}",
            data=data,
            method=method,
            headers={"Content-Type": "application/json", "Accept": "application/json"},
        )
        try:
            with self._open(request, timeout=self._timeout) as response:
                return json.loads(response.read())
        except urllib.error.HTTPError as error:
            raise SimulatorError(_describe_http_error(error)) from error
        except (urllib.error.URLError, OSError) as error:
            raise SimulatorError(
                f"Cannot reach the API at {self.base_url} ({error}). Is it running?"
            ) from error

    def latest_observation(self, pid: str) -> dict[str, Any] | None:
        """The patient's newest stored Observation, or None if the patient does not exist."""
        try:
            page = self._request(
                "GET", f"/patients/{urllib.parse.quote(pid, safe='')}/observations?limit=1"
            )
        except SimulatorError as error:
            if str(error).startswith("HTTP 404"):
                return None
            raise
        items = page.get("items", [])
        return dict(items[0]) if items else None

    def post_observations(self, observations: list[dict[str, Any]]) -> tuple[int, int]:
        """POST to /observations/batch (in chunks of the API's batch limit). Returns
        (created, duplicates)."""
        created = duplicates = 0
        for chunk in chunks(observations, self._batch_size):
            result = self._request("POST", "/observations/batch", {"observations": chunk})
            created += int(result["created"])
            duplicates += int(result["duplicates"])
        return created, duplicates


# ---------- the loop ----------


def run(
    client: ApiClient,
    n_patients: int,
    seed: int,
    hours: int = 48,
    interval: float = 3.0,
    steps: int | None = None,
    now: Callable[[], datetime] = lambda: datetime.now(UTC),
    sleep: Callable[[float], None] | None = None,
    log: Callable[[str], None] = print,
) -> int:
    """Send steps until `steps` were sent, the timeline reaches the clock, or Ctrl+C.

    Returns the process exit code. `now`, `sleep` and `log` can be replaced in tests.
    """
    pause = sleep if sleep is not None else time.sleep
    first = patient_id(0)
    stored = client.latest_observation(first)
    if stored is None:
        log(
            f"Patient {first} not found at {client.base_url}. Seed the database first, e.g.:\n"
            f"  python -m app.seed --patients {n_patients} --seed {seed} --hours {hours} --reset"
        )
        return 1
    if expected_observation(seed, hours, stored) != stored:
        log(
            f"The newest stored reading of {first} ({stored.get('id')}, "
            f"{stored.get('effectiveDateTime')}) is not what --seed {seed} --hours {hours} "
            "generates, so this run would not continue the stored timeline. Use the same --seed "
            "and --hours as the seed run, or re-seed with --reset."
        )
        return 1
    latest = _parse_time(stored["effectiveDateTime"])
    log(f"Resuming after the newest stored reading ({latest:%Y-%m-%d %H:%M} UTC).")

    for sent, step in enumerate(next_steps(n_patients, seed, hours, after=latest)):
        if steps is not None and sent >= steps:
            break
        if sent > 0:
            pause(interval)
        if too_far_ahead(step.time, now()):
            log(
                f"Stopping: the next step ({step.time:%Y-%m-%d %H:%M} UTC) is in the future, "
                "and the API rejects readings more than "
                f"{int(MAX_CLOCK_SKEW.total_seconds() // 60)} minutes ahead of its clock. "
                "The synthetic timeline has caught up with real time. To replay again, re-seed "
                "with --reset."
            )
            return 0
        created, duplicates = client.post_observations(step.observations)
        log(
            f"Sent step {step.time:%Y-%m-%d %H:%M} UTC: {created} created, "
            f"{duplicates} already stored ({n_patients} patients)."
        )
    return 0


def _positive_int(text: str) -> int:
    value = int(text)
    if value < 1:
        raise argparse.ArgumentTypeError("must be at least 1")
    return value


def _positive_float(text: str) -> float:
    value = float(text)
    if value <= 0:
        raise argparse.ArgumentTypeError("must be greater than 0")
    return value


def main(argv: list[str] | None = None, client: ApiClient | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Replay synthetic vital signs through the HTTP API, one step per tick."
    )
    parser.add_argument("--api-url", default=DEFAULT_API_URL, help=f"default {DEFAULT_API_URL}")
    parser.add_argument("--patients", type=_positive_int, default=20, help="same as the seed run")
    parser.add_argument("--seed", type=int, default=42, help="same as the seed run")
    parser.add_argument("--hours", type=_positive_int, default=48, help="same as the seed run")
    parser.add_argument(
        "--interval", type=_positive_float, default=3.0, help="seconds between steps (default 3)"
    )
    parser.add_argument(
        "--steps", type=_positive_int, default=None, help="stop after N steps (default: no limit)"
    )
    args = parser.parse_args(argv)

    api = client or ApiClient(args.api_url)
    try:
        return run(api, args.patients, args.seed, args.hours, args.interval, args.steps)
    except KeyboardInterrupt:
        print("Stopped by user.")
        return 0
    except SimulatorError as error:
        print(f"Error: {error}")
        if str(error).startswith("HTTP 409"):
            print(
                "The database holds different data under the same ids. Use the same --seed and "
                "--hours as the seed run, or re-seed with --reset."
            )
        return 1
    except ValueError as error:  # e.g. --hours shorter than one step
        print(f"Error: {error}")
        return 1


if __name__ == "__main__":
    sys.exit(main())
