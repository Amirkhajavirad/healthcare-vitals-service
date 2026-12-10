"""Ingest benchmark against the running docker compose stack. Standard library only.

    docker compose up -d --build                  # repo root
    python backend/scripts/bench_ingest.py        # any Python 3.12+, no virtualenv needed

What it does:
1. Builds N synthetic observations (all five vitals, values in a normal range) for patients
   named `bench-0001`, `bench-0002`, ... and sends them to POST /api/v1/observations/batch in
   batches of --batch-size, one request after another over one keep-alive connection.
   Measures observations per second and the latency of each request (p50, p95, max).
2. Sends the same batches again and checks that the API reports every item as a duplicate
   (idempotent ingestion), timing that pass too.
3. Times GET /api/v1/patients and GET /api/v1/patients/bench-0001/score-history
   (--reads times each).
4. Writes docs/benchmarks/ingest.json (all numbers) and ingest.md (summary) with the date, the
   settings, the Python version and the machine (OS, CPU, RAM, what Docker reports).
5. Deletes the bench-* patients again (through `docker compose exec db psql`), unless --keep.
   `--cleanup-only` just deletes them.

It measures ONE sequential client on ONE machine: not the server's maximum, and not a promise
for any other machine.
"""

from __future__ import annotations

import argparse
import ctypes
import http.client
import json
import math
import os
import platform
import statistics
import subprocess
import sys
import time
from collections.abc import Iterator, Sequence
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any
from urllib.parse import urlsplit

REPO_ROOT = Path(__file__).resolve().parents[2]
OUT_DIR = REPO_ROOT / "docs" / "benchmarks"

# Benchmark patients are kept apart from the demo (syn-*) by this prefix. It is a constant on
# purpose: it is put into the cleanup SQL, so it must never come from user input.
PREFIX = "bench-"
BASE_TIME = datetime(2026, 1, 1, tzinfo=UTC)  # in the past, so no clock-skew rejections
STEP = timedelta(minutes=5)
LOINC = "http://loinc.org"
UCUM = "http://unitsofmeasure.org"
VITALS_PER_STEP = 5

# ---------------------------------------------------------------- pure parts (unit tested)


def bench_patient_id(index: int) -> str:
    return f"{PREFIX}{index + 1:04d}"


def _obs(obs_id: str, pid: str, when: datetime, code: str, **value: Any) -> dict[str, Any]:
    return {
        "resourceType": "Observation",
        "id": obs_id,
        "status": "final",
        "code": {"coding": [{"system": LOINC, "code": code}]},
        "subject": {"reference": f"Patient/{pid}"},
        "effectiveDateTime": when.isoformat().replace("+00:00", "Z"),
        **value,
    }


def _qty(value: float, ucum: str) -> dict[str, Any]:
    return {"value": value, "unit": ucum, "system": UCUM, "code": ucum}


def step_observations(patient: int, step: int) -> list[dict[str, Any]]:
    """The five vitals of one patient at one time step. Values stay in a normal adult range
    with a small deterministic wobble, so the benchmark does not open alerts."""
    pid = bench_patient_id(patient)
    when = BASE_TIME + STEP * step
    wobble = (patient + step) % 3
    tag = f"{pid}-{step:05d}"
    return [
        _obs(f"{tag}-hr", pid, when, "8867-4", valueQuantity=_qty(70 + wobble, "/min")),
        _obs(f"{tag}-rr", pid, when, "9279-1", valueQuantity=_qty(15 + wobble, "/min")),
        _obs(f"{tag}-spo2", pid, when, "59408-5", valueQuantity=_qty(97 + wobble % 2, "%")),
        _obs(f"{tag}-temp", pid, when, "8310-5", valueQuantity=_qty(36.8, "Cel")),
        _obs(
            f"{tag}-bp",
            pid,
            when,
            "85354-9",
            component=[
                {
                    "code": {"coding": [{"system": LOINC, "code": "8480-6"}]},
                    "valueQuantity": _qty(120 + wobble, "mm[Hg]"),
                },
                {
                    "code": {"coding": [{"system": LOINC, "code": "8462-4"}]},
                    "valueQuantity": _qty(78, "mm[Hg]"),
                },
            ],
        ),
    ]


def build_observations(n: int, patients: int) -> list[dict[str, Any]]:
    """Exactly n observations: time step by time step, every patient's five vitals per step."""
    if n < 1 or patients < 1:
        raise ValueError("n and patients must be at least 1")
    out: list[dict[str, Any]] = []
    step = 0
    while len(out) < n:
        for patient in range(patients):
            out.extend(step_observations(patient, step))
            if len(out) >= n:
                break
        step += 1
    return out[:n]


def batches(items: Sequence[Any], size: int) -> Iterator[Sequence[Any]]:
    if size < 1:
        raise ValueError("batch size must be at least 1")
    for start in range(0, len(items), size):
        yield items[start : start + size]


def percentile(values: Sequence[float], p: float) -> float:
    """Nearest-rank percentile (no interpolation): the smallest value with at least p% of the
    values at or below it."""
    if not values:
        raise ValueError("no values")
    if not 0 < p <= 100:
        raise ValueError("p must be in (0, 100]")
    ordered = sorted(values)
    return ordered[math.ceil(p / 100 * len(ordered)) - 1]


def summarize_ms(seconds: Sequence[float]) -> dict[str, float]:
    """Latency summary in milliseconds, rounded to 0.1 ms."""
    ms = [s * 1000 for s in seconds]
    return {
        "count": len(ms),
        "p50_ms": round(percentile(ms, 50), 1),
        "p95_ms": round(percentile(ms, 95), 1),
        "max_ms": round(max(ms), 1),
        "mean_ms": round(statistics.fmean(ms), 1),
    }


def throughput(count: int, seconds: float) -> float:
    if seconds <= 0:
        raise ValueError("seconds must be positive")
    return round(count / seconds, 1)


def markdown(report: dict[str, Any]) -> str:
    s = report["settings"]
    first, again = report["ingest"], report["resend"]
    lines = [
        "# Ingest benchmark",
        "",
        "Generated by `backend/scripts/bench_ingest.py`. Do not edit by hand: re-run the script.",
        "One sequential client on one machine: these numbers describe this run only, not the",
        "server's maximum and not other machines.",
        "",
        f"- Date: {report['date']}",
        f"- API: {s['api_url']}",
        f"- Observations: {s['n']} for {s['patients']} patients, batch size {s['batch_size']} "
        f"({first['requests']} requests per pass)",
        *(f"- {key.replace('_', ' ')}: {value}" for key, value in report["machine"].items()),
        "",
        "## POST /observations/batch",
        "",
        "| Pass | Result | Observations/s | p50 | p95 | max |",
        "|---|---|---|---|---|---|",
    ]
    for name, data in (("first send", first), ("same batches again", again)):
        lat = data["latency"]
        lines.append(
            f"| {name} | {data['created']} created, {data['duplicates']} duplicates | "
            f"{data['observations_per_second']} | {lat['p50_ms']} ms | {lat['p95_ms']} ms | "
            f"{lat['max_ms']} ms |"
        )
    lines += [
        "",
        f"Idempotency: {'every' if again['all_duplicates'] else 'NOT every'} re-sent observation "
        "was reported as a duplicate.",
        f"Alerts opened by the benchmark data: {report['alerts_opened']}.",
        "",
        "## Reads",
        "",
        "| Request | Size | p50 | p95 | max |",
        "|---|---|---|---|---|",
    ]
    for read in report["reads"]:
        lat = read["latency"]
        lines.append(
            f"| `{read['request']}` | {read['size']} | {lat['p50_ms']} ms | "
            f"{lat['p95_ms']} ms | {lat['max_ms']} ms |"
        )
    lines += ["", "All numbers, including every request's latency, are in `ingest.json`.", ""]
    return "\n".join(lines)


# ---------------------------------------------------------------- talking to the stack


class Api:
    """One keep-alive HTTP connection to the API."""

    def __init__(self, base_url: str) -> None:
        parts = urlsplit(base_url)
        if parts.scheme != "http" or not parts.hostname:
            raise SystemExit(f"--api-url must be an http:// URL, got {base_url!r}")
        self.base_url = base_url.rstrip("/")
        self.prefix = parts.path.rstrip("/")
        self.conn = http.client.HTTPConnection(parts.hostname, parts.port or 80, timeout=60)

    def call(self, method: str, path: str, body: Any = None) -> tuple[int, Any, float]:
        data = None if body is None else json.dumps(body).encode()
        headers = {"Content-Type": "application/json"} if data else {}
        started = time.perf_counter()
        self.conn.request(method, self.prefix + path, body=data, headers=headers)
        response = self.conn.getresponse()
        raw = response.read()
        elapsed = time.perf_counter() - started
        return response.status, json.loads(raw) if raw else None, elapsed


def send_all(api: Api, observations: Sequence[dict[str, Any]], size: int) -> dict[str, Any]:
    latencies: list[float] = []
    created = duplicates = 0
    started = time.perf_counter()
    for batch in batches(observations, size):
        status, body, elapsed = api.call(
            "POST", "/api/v1/observations/batch", {"observations": list(batch)}
        )
        if status != 200:
            raise SystemExit(f"Batch request failed: HTTP {status}: {body}")
        latencies.append(elapsed)
        created += body["created"]
        duplicates += body["duplicates"]
    total = time.perf_counter() - started
    return {
        "requests": len(latencies),
        "created": created,
        "duplicates": duplicates,
        "seconds": round(total, 3),
        "observations_per_second": throughput(len(observations), total),
        "latency": summarize_ms(latencies),
        "latencies_ms": [round(s * 1000, 2) for s in latencies],
    }


def time_reads(api: Api, path: str, repeats: int, size_of: Any) -> dict[str, Any]:
    latencies: list[float] = []
    size = ""
    for _ in range(repeats):
        status, body, elapsed = api.call("GET", path)
        if status != 200:
            raise SystemExit(f"GET {path} failed: HTTP {status}: {body}")
        latencies.append(elapsed)
        size = size_of(body)
    return {"request": f"GET {path}", "size": size, "latency": summarize_ms(latencies)}


def alert_total(api: Api) -> int:
    status, body, _ = api.call("GET", "/api/v1/alerts?limit=1")
    if status != 200:
        raise SystemExit(f"GET /alerts failed: HTTP {status}")
    return int(body["total"])


def cleanup() -> None:
    sql = (
        "BEGIN;"
        f"DELETE FROM alerts WHERE patient_id LIKE '{PREFIX}%';"
        f"DELETE FROM observations WHERE patient_id LIKE '{PREFIX}%';"
        f"DELETE FROM patients WHERE id LIKE '{PREFIX}%';"
        "COMMIT;"
    )
    command = ["docker", "compose", "exec", "-T", "db", "psql", "-U", "vitals", "-d", "vitals"]
    command += ["-v", "ON_ERROR_STOP=1", "-c", sql]
    print(f"Deleting the {PREFIX}* patients ...")
    try:
        subprocess.run(command, cwd=REPO_ROOT, check=True)
    except (OSError, subprocess.CalledProcessError) as error:
        raise SystemExit(f"Cleanup failed ({error}). Run it again with --cleanup-only.") from error


# ---------------------------------------------------------------- machine info


def _command(*args: str) -> str:
    try:
        return subprocess.run(args, capture_output=True, text=True, check=True).stdout.strip()
    except (OSError, subprocess.CalledProcessError):
        return "unknown"


def _cpu_model() -> str:
    if sys.platform == "win32":
        import winreg

        try:
            key = winreg.OpenKey(
                winreg.HKEY_LOCAL_MACHINE, r"HARDWARE\DESCRIPTION\System\CentralProcessor\0"
            )
            return str(winreg.QueryValueEx(key, "ProcessorNameString")[0]).strip()
        except OSError:
            return platform.processor() or "unknown"
    if sys.platform == "darwin":
        return _command("sysctl", "-n", "machdep.cpu.brand_string")
    try:
        for line in Path("/proc/cpuinfo").read_text().splitlines():
            if line.startswith("model name"):
                return line.split(":", 1)[1].strip()
    except OSError:
        pass
    return platform.processor() or "unknown"


def _ram_gb() -> float | str:
    if sys.platform == "win32":

        class MemoryStatus(ctypes.Structure):
            _fields_ = [
                ("dwLength", ctypes.c_ulong),
                ("dwMemoryLoad", ctypes.c_ulong),
                ("ullTotalPhys", ctypes.c_ulonglong),
                ("ullAvailPhys", ctypes.c_ulonglong),
                ("ullTotalPageFile", ctypes.c_ulonglong),
                ("ullAvailPageFile", ctypes.c_ulonglong),
                ("ullTotalVirtual", ctypes.c_ulonglong),
                ("ullAvailVirtual", ctypes.c_ulonglong),
                ("sullAvailExtendedVirtual", ctypes.c_ulonglong),
            ]

        status = MemoryStatus()
        status.dwLength = ctypes.sizeof(MemoryStatus)
        if ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(status)):
            return round(status.ullTotalPhys / 1024**3, 1)
        return "unknown"
    if sys.platform == "darwin":
        raw = _command("sysctl", "-n", "hw.memsize")
        return round(int(raw) / 1024**3, 1) if raw.isdigit() else "unknown"
    try:
        for line in Path("/proc/meminfo").read_text().splitlines():
            if line.startswith("MemTotal:"):
                return round(int(line.split()[1]) / 1024**2, 1)
    except OSError:
        pass
    return "unknown"


def machine_info(note: str) -> dict[str, Any]:
    docker = _command("docker", "info", "--format", "{{.ServerVersion}}|{{.NCPU}}|{{.MemTotal}}")
    version, cpus, mem = (docker.split("|") + ["unknown"] * 3)[:3]
    docker_mem = f"{int(mem) / 1024**3:.1f} GB" if mem.isdigit() else mem
    return {
        "os": platform.platform(),
        "cpu": f"{_cpu_model()}, {os.cpu_count()} logical cores",
        "ram_gb": _ram_gb(),
        "python": platform.python_version(),
        "docker": f"server {version}, {cpus} CPUs and {docker_mem} memory available to Docker",
        "note": note,
    }


# ---------------------------------------------------------------- main


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0] if __doc__ else None)
    parser.add_argument("--api-url", default="http://localhost:8000")
    parser.add_argument("-n", type=int, default=10_000, help="observations to send (default 10000)")
    parser.add_argument("--patients", type=int, default=50, help="bench patients (default 50)")
    parser.add_argument("--batch-size", type=int, default=500, help="per request (default 500)")
    parser.add_argument("--reads", type=int, default=50, help="timed GETs per endpoint")
    parser.add_argument(
        "--note",
        default="The API and the database ran in docker compose on the same machine as the script.",
        help="free text saved with the results, e.g. what kind of machine this is",
    )
    parser.add_argument("--keep", action="store_true", help="do not delete the bench data")
    parser.add_argument("--cleanup-only", action="store_true", help="only delete the bench data")
    args = parser.parse_args(argv)

    if args.cleanup_only:
        cleanup()
        return 0
    if min(args.n, args.patients, args.batch_size, args.reads) < 1:
        parser.error("-n, --patients, --batch-size and --reads must be at least 1")

    api = Api(args.api_url)
    status, _, _ = api.call("GET", "/api/v1/patients/" + bench_patient_id(0) + "/score")
    if status != 404:
        raise SystemExit(f"{bench_patient_id(0)} already exists: run with --cleanup-only first.")

    observations = build_observations(args.n, args.patients)
    alerts_before = alert_total(api)
    print(f"Sending {len(observations)} observations in batches of {args.batch_size} ...")
    first = send_all(api, observations, args.batch_size)
    print("Sending the same batches again (all should be duplicates) ...")
    again = send_all(api, observations, args.batch_size)
    again["all_duplicates"] = again["duplicates"] == len(observations) and again["created"] == 0
    alerts_opened = alert_total(api) - alerts_before

    print(f"Timing reads ({args.reads} each) ...")
    reads = [
        time_reads(api, "/api/v1/patients", args.reads, lambda b: f"{b['total']} patients"),
        time_reads(
            api,
            f"/api/v1/patients/{bench_patient_id(0)}/score-history",
            args.reads,
            lambda b: f"{len(b['points'])} points",
        ),
    ]
    report = {
        "date": datetime.now(UTC).isoformat(timespec="seconds"),
        "settings": {
            "api_url": args.api_url,
            "n": len(observations),
            "patients": args.patients,
            "batch_size": args.batch_size,
            "reads": args.reads,
            "client": "one sequential client, one keep-alive HTTP connection (http.client)",
        },
        "machine": machine_info(args.note),
        "ingest": first,
        "resend": again,
        "alerts_opened": alerts_opened,
        "reads": reads,
    }
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    (OUT_DIR / "ingest.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    (OUT_DIR / "ingest.md").write_text(markdown(report), encoding="utf-8")
    print(f"Wrote {OUT_DIR / 'ingest.json'} and ingest.md")
    print(markdown(report))

    ok = first["created"] == len(observations) and again["all_duplicates"]
    if not args.keep:
        cleanup()
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
