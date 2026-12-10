import { expect, test, type Page } from "@playwright/test";

// Data: the demo seed plus the 12 held-back steps (e2e/global-setup.ts), seed 42.
// syn-004 deteriorates and has open Medium and High alerts in that data.
const NOTICE = "Synthetic data only, not a medical device, not clinically validated";
const PATIENT = "syn-004";

const patientRows = (page: Page) => page.getByRole("table").locator("tbody tr");

test("patient list loads and shows the synthetic-data notice", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByRole("banner").getByText(NOTICE)).toBeVisible();
  await expect(page.getByRole("contentinfo").getByText(NOTICE)).toBeVisible();
  await expect(patientRows(page)).toHaveCount(20);
});

test("search by patient id and filter by risk level", async ({ page }) => {
  await page.goto("/");
  await expect(patientRows(page)).toHaveCount(20);

  await page.getByLabel("Search by patient id").fill(PATIENT);
  await expect(patientRows(page)).toHaveCount(1);
  await expect(patientRows(page).first().getByRole("link", { name: PATIENT })).toBeVisible();

  await page.getByLabel("Search by patient id").fill("");
  const high = page.getByRole("button", { name: /^▲?\s*High/ });
  // The chip shows how many patients are High, e.g. "High (5)".
  const count = Number((await high.textContent())?.match(/\((\d+)\)/)?.[1]);
  expect(count).toBeGreaterThan(0);
  await high.click();
  await expect(high).toHaveAttribute("aria-pressed", "true");
  await expect(patientRows(page)).toHaveCount(count);
  for (const row of await patientRows(page).all()) {
    // The accessible name is what a screen reader announces: text, not only the colour/symbol.
    await expect(row).toHaveAccessibleName(/Risk level: High /);
  }
});

test("a patient page shows the score ring, the vital tiles and both kinds of chart", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: PATIENT, exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/patients/${PATIENT}$`));
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(`Patient ${PATIENT}`);

  await expect(page.getByRole("img", { name: /^Score \d+ out of a possible \d+\. Risk level:/ })).toBeVisible();
  const tiles = page.getByRole("region", { name: "Latest vitals" });
  await expect(tiles.getByRole("listitem")).toHaveCount(5);

  await expect(page.getByRole("heading", { name: "Score over time" })).toBeVisible();
  await expect(page.getByRole("img", { name: /^Score over time/ })).toBeVisible();
  for (const title of ["Heart rate", "Respiratory rate", "Oxygen saturation", "Body temperature", "Blood pressure"]) {
    await expect(page.getByRole("heading", { level: 3, name: new RegExp(`^${title}`) })).toBeVisible();
  }
  // Score bands from GET /scoring/config, listed as text under each scored chart.
  await expect(page.getByText(/^Score bands/)).toHaveCount(5);
  await expect(page.getByText(/apply to the systolic value only/)).toBeVisible();
});

test("the theme choice survives a reload", async ({ page }) => {
  await page.goto("/");
  const html = page.locator("html");
  const before = await html.getAttribute("data-theme");
  const after = before === "dark" ? "light" : "dark";
  await page.getByRole("button", { name: `Switch to ${after} theme` }).click();
  await expect(html).toHaveAttribute("data-theme", after);
  await page.reload();
  await expect(html).toHaveAttribute("data-theme", after);
  await expect(page.getByRole("button", { name: `Switch to ${before} theme` })).toBeVisible();
});

test("live updates refetch, so the 'Last fetched' time changes", async ({ page }) => {
  await page.goto("/");
  const fetched = page.getByText(/^Last fetched \d\d:\d\d:\d\d UTC$/);
  await expect(fetched).toBeVisible();
  const first = await fetched.textContent();

  await page.getByRole("button", { name: "Live updates" }).click();
  await expect(page.getByRole("button", { name: "Live updates" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("status").filter({ hasText: /^.?Live \(every/ })).toBeVisible();
  // Polling every 5 seconds: wait (up to 15 s) for a new fetch time, no fixed sleep.
  await expect.poll(() => fetched.textContent(), { timeout: 15_000 }).not.toBe(first);
});

test("acknowledging an alert is saved", async ({ page }) => {
  await page.goto(`/patients/${PATIENT}`);
  const buttons = page.getByRole("button", { name: /^Acknowledge (medium|high) alert/ });
  await expect(buttons.first()).toBeVisible();
  const open = await buttons.count();

  const name = await buttons.first().getAttribute("aria-label");
  await buttons.first().click();
  await expect(page.getByRole("button", { name: name! })).toHaveCount(0);
  await expect(buttons).toHaveCount(open - 1);

  await page.reload();
  await expect(page.getByRole("heading", { name: "Alert history" })).toBeVisible();
  await expect(buttons).toHaveCount(open - 1);
});
