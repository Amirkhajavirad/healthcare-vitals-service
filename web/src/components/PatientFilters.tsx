import type { Level } from "../api/types";
import { LEVEL_DISPLAY, LEVELS } from "../lib/levels";

interface Props {
  query: string;
  onQueryChange: (query: string) => void;
  levels: ReadonlySet<Level>;
  onToggleLevel: (level: Level) => void;
  onClearLevels: () => void;
  counts: Record<Level, number>;
}

/** Search by patient id and level filter chips (toggle buttons; none pressed = all levels). */
export function PatientFilters({ query, onQueryChange, levels, onToggleLevel, onClearLevels, counts }: Props) {
  return (
    <div className="toolbar">
      <div className="search">
        <label htmlFor="patient-search">Search by patient id</label>
        <input
          id="patient-search"
          type="search"
          value={query}
          placeholder="e.g. syn-004"
          autoComplete="off"
          onChange={(event) => onQueryChange(event.target.value)}
        />
      </div>
      <fieldset className="chips">
        <legend>Filter by risk level</legend>
        <button type="button" className="chip" aria-pressed={levels.size === 0} onClick={onClearLevels}>
          All levels
        </button>
        {LEVELS.map((level) => (
          <button
            key={level}
            type="button"
            className="chip"
            aria-pressed={levels.has(level)}
            onClick={() => onToggleLevel(level)}
          >
            <span aria-hidden="true">{LEVEL_DISPLAY[level].symbol}</span>
            {LEVEL_DISPLAY[level].text}
            <span className="chip-count">({counts[level]})</span>
          </button>
        ))}
      </fieldset>
    </div>
  );
}
