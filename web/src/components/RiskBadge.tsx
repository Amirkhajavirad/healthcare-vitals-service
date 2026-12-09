import type { Level } from "../api/types";

// Colour is never the only signal: every badge also has a text label and a symbol.
const LABELS: Record<Level, { text: string; symbol: string }> = {
  high: { text: "High", symbol: "▲" },
  medium: { text: "Medium", symbol: "◆" },
  low: { text: "Low", symbol: "●" },
  unknown: { text: "Unknown", symbol: "?" },
};

export function RiskBadge({ level }: { level: Level }) {
  const { text, symbol } = LABELS[level];
  return (
    <span className={`badge badge-${level}`}>
      <span className="visually-hidden">Risk level: </span>
      <span aria-hidden="true">{symbol}</span> {text}
    </span>
  );
}
