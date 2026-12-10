// Checks the colour tokens in styles.css against WCAG 2 contrast minimums, in BOTH themes:
// 4.5:1 for text, 3:1 for non-text marks (bars, rings, focus outlines, chart lines).
import css from "../styles.css?raw";
import { BAND_MAX_OPACITY } from "../lib/bands";

function themeTokens(theme: "dark" | "light"): Record<string, string> {
  const selector = `:root[data-theme="${theme}"] {`;
  const start = css.indexOf(selector);
  if (start < 0) throw new Error(`theme block ${theme} not found`);
  const body = css.slice(start, css.indexOf("}", start));
  return Object.fromEntries([...body.matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{6})\b/g)].map((m) => [m[1], m[2]]));
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const TEXT = 4.5;
const NON_TEXT = 3;
const LEVELS = ["high", "medium", "low", "unknown"];

// [foreground token, background token, minimum]
const PAIRS: [string, string, number][] = [
  ...["bg", "surface", "surface-2"].flatMap((bg): [string, string, number][] => [
    ["text", bg, TEXT],
    ["muted", bg, TEXT],
    ["accent-text", bg, TEXT],
  ]),
  ["on-accent", "accent", TEXT], // primary buttons; Live toggle and filter chips when pressed
  ["on-accent", "accent-hover", TEXT], // Live toggle and filter chips when pressed AND hovered
  ["notice-fg", "notice-bg", TEXT],
  ["error-fg", "error-bg", TEXT],
  ["sidebar-text", "sidebar-bg", TEXT],
  ["sidebar-muted", "sidebar-bg", TEXT],
  ["sidebar-text", "sidebar-active", TEXT],
  ["chart-alert", "surface", TEXT],
  ["text", "highlight", TEXT], // a changed row while it is highlighted
  ["accent-text", "highlight", TEXT],
  ["muted", "highlight", TEXT],
  ["risk-low-fg", "bg", TEXT], // "Live" indicator text in the top bar
  ["focus", "bg", NON_TEXT],
  ["focus", "surface", NON_TEXT],
  ["focus", "sidebar-bg", NON_TEXT],
  ["border-strong", "surface", NON_TEXT],
  ["chart-1", "surface", NON_TEXT],
  ["chart-2", "surface", NON_TEXT],
  ...LEVELS.flatMap((level): [string, string, number][] => [
    [`risk-${level}-fg`, `risk-${level}-bg`, TEXT], // badge text
    [`risk-${level}-fg`, "surface", TEXT], // symbols on cards and legends
    [`risk-${level}-fg`, "surface-2", TEXT], // badge text colour on a hovered row
    [`risk-${level}`, "surface", NON_TEXT], // bar segments, gauge ring
    [`risk-${level}`, "surface-2", NON_TEXT], // segments on the bar track
  ]),
];

describe.each(["dark", "light"] as const)("%s theme colour contrast", (theme) => {
  const tokens = themeTokens(theme);

  it.each(PAIRS)("%s on %s is at least %s:1", (fg, bg, min) => {
    expect(tokens[fg], `--${fg} missing`).toBeDefined();
    expect(tokens[bg], `--${bg} missing`).toBeDefined();
    expect(contrast(tokens[fg], tokens[bg])).toBeGreaterThanOrEqual(min);
  });
});

/** `fg` painted at `alpha` over `bg` (how a tinted chart area looks). */
function blend(fg: string, bg: string, alpha: number): string {
  const channel = (hex: string, i: number) => parseInt(hex.slice(i, i + 2), 16);
  return (
    "#" +
    [1, 3, 5]
      .map((i) => Math.round(channel(fg, i) * alpha + channel(bg, i) * (1 - alpha)))
      .map((v) => v.toString(16).padStart(2, "0"))
      .join("")
  );
}

describe.each(["dark", "light"] as const)("%s theme score-band labels", (theme) => {
  it("text stays readable on the strongest band tint", () => {
    const tokens = themeTokens(theme);
    const tinted = blend(tokens["risk-medium"], tokens["surface"], BAND_MAX_OPACITY);
    expect(contrast(tokens["text"], tinted)).toBeGreaterThanOrEqual(TEXT);
  });
});

describe("risk colours", () => {
  it.each(["dark", "light"] as const)("are four different colours in the %s theme", (theme) => {
    const tokens = themeTokens(theme);
    expect(new Set(LEVELS.map((level) => tokens[`risk-${level}`])).size).toBe(4);
  });

  it("are computed correctly (black on white is 21:1)", () => {
    expect(contrast("#000000", "#ffffff")).toBeCloseTo(21);
  });
});
