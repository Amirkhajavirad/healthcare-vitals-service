import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

// Automated axe checks (WCAG 2.0/2.1, levels A and AA) on the two pages in both themes.
// This finds only what a tool can find: it does not prove the dashboard is accessible.
const PAGES = [
  { name: "patient list", path: "/", ready: "All patients" },
  { name: "patient page", path: "/patients/syn-004", ready: "Vital signs over time" },
];
const THEMES = ["dark", "light"] as const;

for (const theme of THEMES) {
  for (const target of PAGES) {
    test(`axe: ${target.name}, ${theme} theme`, async ({ page }) => {
      await page.addInitScript((value) => window.localStorage.setItem("vitals-dashboard-theme", value), theme);
      await page.goto(target.path);
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      await expect(page.getByRole("heading", { name: target.ready })).toBeVisible();
      // Wait until every loading skeleton is gone, so axe sees the finished page.
      await expect(page.locator(".skeleton-group")).toHaveCount(0);

      const results = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
        .analyze();
      const summary = results.violations.map(
        (v) => `${v.id} (${v.impact}): ${v.help}\n  ${v.nodes.map((n) => n.target.join(" ")).join("\n  ")}`,
      );
      // Guard against a scan of an empty page: axe must have checked real content.
      expect(results.passes.length).toBeGreaterThan(10);
      test.info().annotations.push({
        type: "axe",
        description: `${results.passes.length} rules passed, ${results.incomplete.length} need manual review, ${results.violations.length} violations`,
      });
      expect(summary, summary.join("\n")).toEqual([]);
    });
  }
}

// The rendered text/background contrast of the Live updates toggle (and a pressed filter chip)
// in every state, measured from computed styles: a token test alone missed that a more specific
// hover rule replaced the pressed background. Transitions are off (reduced motion) so the
// colours read are the final ones.
type Rgba = [number, number, number, number];
const parseColor = (value: string): Rgba => {
  const [r, g, b, a = 1] = (value.match(/[\d.]+/g) ?? []).map(Number);
  return [r, g, b, a];
};
const channel = (v: number) => {
  const c = v / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
const luminance = ([r, g, b]: Rgba) => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
const ratio = (a: Rgba, b: Rgba) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

/** Text colour and the effective (first opaque) background behind the element. */
async function colours(locator: import("@playwright/test").Locator) {
  const [fg, bg] = await locator.evaluate((element) => {
    let node: Element | null = element;
    let background = "rgb(255, 255, 255)";
    while (node) {
      const value = getComputedStyle(node).backgroundColor;
      if (!/rgba\(.*,\s*0\)$/.test(value) && value !== "transparent") {
        background = value;
        break;
      }
      node = node.parentElement;
    }
    return [getComputedStyle(element).color, background];
  });
  return { fg: parseColor(fg), bg: parseColor(bg), text: `${fg} on ${bg}` };
}

const VIEWPORTS = [
  { name: "desktop", size: { width: 1400, height: 800 } },
  { name: "mobile", size: { width: 390, height: 844 } },
];

for (const theme of THEMES) {
  for (const viewport of VIEWPORTS) {
    test(`Live toggle and filter chip contrast in every state, ${theme} theme, ${viewport.name}`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.setViewportSize(viewport.size);
      await page.addInitScript((value) => window.localStorage.setItem("vitals-dashboard-theme", value), theme);
      await page.goto("/");
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      await expect(page.locator(".skeleton-group")).toHaveCount(0);

      const toggle = page.getByRole("button", { name: "Live updates" });
      const away = page.getByRole("heading", { level: 1 });
      // A background-color transition (even at 0.01 ms) ends a frame later than the instant
      // color change, so read again over a few frames; a real failure keeps failing.
      const check = async (target: import("@playwright/test").Locator, state: string) => {
        let measured = { value: 0, text: "" };
        for (let attempt = 0; attempt < 10 && measured.value < 4.5; attempt++) {
          await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
          const c = await colours(target);
          measured = { value: ratio(c.fg, c.bg), text: c.text };
        }
        expect(measured.value, `${state}: ${measured.text}`).toBeGreaterThanOrEqual(4.5);
      };

      await check(toggle, "Live toggle off");
      await toggle.hover();
      await check(toggle, "Live toggle off, hovered");
      await away.hover();
      await toggle.focus();
      await check(toggle, "Live toggle off, focused");
      await toggle.click(); // the pointer stays on it: pressed AND hovered
      await expect(toggle).toHaveAttribute("aria-pressed", "true");
      await check(toggle, "Live toggle on, hovered");
      await away.hover();
      await check(toggle, "Live toggle on");
      await toggle.focus();
      await check(toggle, "Live toggle on, focused");
      await toggle.press("Enter");
      await expect(toggle).toHaveAttribute("aria-pressed", "false");
      await check(toggle, "Live toggle off again, focused");

      const chip = page.getByRole("button", { name: /^▲?\s*High/ });
      await chip.click();
      await expect(chip).toHaveAttribute("aria-pressed", "true");
      await check(chip, "High chip pressed, hovered");
      await away.hover();
      await check(chip, "High chip pressed");
    });
  }
}
