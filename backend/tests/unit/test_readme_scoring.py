"""The scoring tables in README.md must match backend/app/config.py.

The README shows each band as an inclusive range at the precision it is written in ("9-11",
"35.1-36.0", "≤8", "≥25"). config.py stores half-open bands [lower, upper). So "9-11" means
[9, 12) and "35.1-36.0" means [35.1, 36.1): the upper bound is the written number plus one unit
of its last decimal place. Decimal is used so 36.0 + 0.1 is exactly 36.1.
"""

import re
from decimal import Decimal
from pathlib import Path

import pytest

from app.config import LEVEL_HIGH_MIN, LEVEL_MEDIUM_MIN, MAX_READING_AGE, SCORED_VITALS
from app.scoring import band_intervals, max_possible_total

README = Path(__file__).resolve().parents[3] / "README.md"

# README row label (text before " (unit)") -> config key. Labels only, no numbers.
ROW_TO_KEY = {
    "Respiratory rate": "respiratory_rate",
    "Oxygen saturation": "oxygen_saturation",
    "Systolic BP": "systolic_bp",
    "Heart rate": "heart_rate",
    "Temperature": "temperature",
}

Band = tuple[Decimal | None, Decimal | None, int]  # [lower, upper), points; None = unbounded


def _table(text: str, header_start: str) -> tuple[list[str], list[list[str]]]:
    """The markdown table whose header row starts with `header_start`: (header, rows)."""
    lines = text.splitlines()
    for i, line in enumerate(lines):
        if line.startswith(header_start):
            rows = []
            for row in lines[i + 2 :]:  # skip the |---| line
                if not row.startswith("|"):
                    break
                rows.append([cell.strip() for cell in row.strip().strip("|").split("|")])
            return [cell.strip() for cell in line.strip().strip("|").split("|")], rows
    raise AssertionError(f"README table starting with {header_start!r} not found")


def _unit(number: str) -> Decimal:
    """One unit of the last decimal place written: '36.0' -> 0.1, '20' -> 1."""
    return Decimal(1).scaleb(Decimal(number).as_tuple().exponent)  # type: ignore[arg-type]


def parse_band(cell: str, points: int) -> Band:
    cell = cell.replace("–", "-").replace(" ", "")
    if m := re.fullmatch(r"≤(\d+(?:\.\d+)?)", cell):
        return None, Decimal(m[1]) + _unit(m[1]), points
    if m := re.fullmatch(r"≥(\d+(?:\.\d+)?)", cell):
        return Decimal(m[1]), None, points
    if m := re.fullmatch(r"(\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)", cell):
        return Decimal(m[1]), Decimal(m[2]) + _unit(m[2]), points
    raise AssertionError(f"cannot read the README band {cell!r}")


def readme_bands(text: str) -> dict[str, list[Band]]:
    header, rows = _table(text, "| Vital | 3 |")
    column_points = [int(h) for h in header[1:]]
    out: dict[str, list[Band]] = {}
    for row in rows:
        label = row[0].split(" (")[0]
        assert label in ROW_TO_KEY, f"unknown README row {row[0]!r}"
        cells = zip(row[1:], column_points, strict=True)
        out[ROW_TO_KEY[label]] = [parse_band(cell, points) for cell, points in cells if cell]
    return out


def config_bands() -> dict[str, list[Band]]:
    def dec(x: float | None) -> Decimal | None:
        return None if x is None else Decimal(str(x))

    return {
        vital.key: [(dec(b.lower), dec(b.upper), b.points) for b in band_intervals(vital.bands)]
        for vital in SCORED_VITALS
    }


def readme_levels(text: str) -> list[tuple[int, int | None, str]]:
    _, rows = _table(text, "| Total | Level |")
    levels: list[tuple[int, int | None, str]] = []
    for total, level in rows:
        if m := re.fullmatch(r"(\d+)-(\d+)", total):
            levels.append((int(m[1]), int(m[2]), level))
        elif m := re.fullmatch(r"(\d+) or more", total):
            levels.append((int(m[1]), None, level))
        else:
            raise AssertionError(f"cannot read the README level row {total!r}")
    return levels


@pytest.fixture(scope="module")
def readme() -> str:
    return README.read_text(encoding="utf-8")


def test_readme_band_table_matches_config(readme: str) -> None:
    assert readme_bands(readme) == config_bands()


def test_readme_level_table_matches_config(readme: str) -> None:
    assert readme_levels(readme) == [
        (0, LEVEL_MEDIUM_MIN - 1, "low"),
        (LEVEL_MEDIUM_MIN, LEVEL_HIGH_MIN - 1, "medium"),
        (LEVEL_HIGH_MIN, None, "high"),
    ]


def test_readme_maximum_total_and_stale_age_match_config(readme: str) -> None:
    max_total = re.search(r"maximum possible total here is (\d+)", readme)
    assert max_total and int(max_total[1]) == max_possible_total()
    stale = re.search(r"more than (\d+) hours older than the patient's newest reading", readme)
    assert stale and int(stale[1]) * 3600 == MAX_READING_AGE.total_seconds()


# The checks above must actually catch a wrong README: change one number and see them fail.


def test_a_changed_band_bound_is_detected(readme: str) -> None:
    assert "| 12-20 |" in readme
    assert readme_bands(readme.replace("| 12-20 |", "| 12-21 |")) != config_bands()


def test_a_changed_decimal_bound_and_points_column_are_detected(readme: str) -> None:
    assert "| 36.1-38.0 |" in readme
    assert readme_bands(readme.replace("| 36.1-38.0 |", "| 36.1-37.9 |")) != config_bands()
    swapped = readme.replace("| Vital | 3 | 2 | 1 | 0 |", "| Vital | 3 | 2 | 0 | 1 |")
    assert readme_bands(swapped) != config_bands()


def test_a_changed_level_threshold_is_detected(readme: str) -> None:
    changed = readme.replace("| 5-6 | medium |", "| 5-7 | medium |")
    assert changed != readme
    assert readme_levels(changed) != readme_levels(readme)


def test_parse_band_reads_each_form() -> None:
    assert parse_band("≤8", 3) == (None, Decimal(9), 3)
    assert parse_band("≥39.1", 2) == (Decimal("39.1"), None, 2)
    assert parse_band("35.1-36.0", 1) == (Decimal("35.1"), Decimal("36.1"), 1)
    assert parse_band("111–219", 0) == (Decimal(111), Decimal(220), 0)
    with pytest.raises(AssertionError):
        parse_band("about 5", 0)
