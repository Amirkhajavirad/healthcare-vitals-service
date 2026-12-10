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
