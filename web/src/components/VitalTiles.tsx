import { formatTime } from "../lib/format";
import { TREND_SYMBOL, describeTrend, formatAge, type VitalTile } from "../lib/trend";

function Age({ tile }: { tile: VitalTile }) {
  const when = formatTime(tile.latestTime);
  if (tile.ageMs <= 0) {
    return <p className="tile-age">{when} · newest reading</p>;
  }
  return (
    <p className="tile-age">
      {when} · {formatAge(tile.ageMs)} before newest reading
    </p>
  );
}

/** Latest value per vital, with a trend arrow (text for screen readers) and the reading's age. */
export function VitalTiles({ tiles }: { tiles: VitalTile[] }) {
  return (
    <section aria-labelledby="tiles-heading">
      <h2 id="tiles-heading">Latest vitals</h2>
      <ul className="tiles">
        {tiles.map((tile) => {
          const trendText = describeTrend(tile.direction, tile.previousText, tile.unit);
          return (
            <li key={tile.id} className="card tile">
              <p className="tile-label">{tile.label}</p>
              <p className="tile-value">
                {tile.latestText}
                <span className="tile-unit">{tile.unit}</span>
                {tile.direction && (
                  <span className="tile-trend" aria-hidden="true" title={trendText}>
                    {TREND_SYMBOL[tile.direction]}
                  </span>
                )}
                <span className="visually-hidden">
                  , {tile.trendBasis ? `${tile.trendBasis} ` : ""}
                  {trendText}
                </span>
              </p>
              <Age tile={tile} />
            </li>
          );
        })}
      </ul>
    </section>
  );
}
