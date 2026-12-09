import type { Level } from "../api/types";
import { LEVEL_DISPLAY } from "../lib/levels";

// Colour is never the only signal: every badge also has a text label and a symbol.
export function RiskBadge({ level }: { level: Level }) {
  const { text, symbol } = LEVEL_DISPLAY[level];
  return (
    <span className={`badge badge-${level}`}>
      <span className="visually-hidden">Risk level: </span>
      <span aria-hidden="true">{symbol}</span> {text}
    </span>
  );
}
