/** Times are always shown in UTC so the screen matches the data, whatever the viewer's timezone. */
export function formatTime(value: string | number): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "—";
  }
  return `${date.toISOString().slice(0, 16).replace("T", " ")} UTC`;
}

/** Compact label for chart axes, e.g. "12-01 06:00". */
export function formatShortTime(value: number): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  return date.toISOString().slice(5, 16).replace("T", " ");
}

/** Wall-clock time in UTC with seconds, e.g. "12:00:05 UTC" (for "Last fetched ..." labels). */
export function formatClock(value: number): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "—";
  }
  return `${date.toISOString().slice(11, 19)} UTC`;
}
