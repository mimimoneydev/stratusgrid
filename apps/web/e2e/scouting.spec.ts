import fs from "node:fs";
import { expect, test, type Page } from "@playwright/test";

/**
 * Browser smoke suite for StratusGrid.
 *
 * Runs against the official-GRID Scouting Room (`/`), the guided Coach Mode,
 * the synthetic sandbox (`/war-room`), the Coach Dossier and the AI Workflow
 * page. The analytics engine is optional: when it is not reachable the app
 * falls back to the embedded aggregate snapshot and these tests still pass.
 */

function trackErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  return errors;
}

test.describe("Official GRID Scouting Room", () => {
  test("loads real aggregates and renders evidence cards with sample sizes", async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto("/");
    await expect(page.getByText(/official grid data/i).first()).toBeVisible();
    await expect(page.getByRole("heading", { name: "Scouting Room" })).toBeVisible();
    await expect(page.getByText(/857 series/i).first()).toBeVisible();

    const inspector = page.getByRole("tabpanel").or(page.locator("aside").last());
    await expect(inspector.getByText("Scouting brief")).toBeVisible();
    await expect(inspector.getByText("Sample").first()).toBeVisible();
    await expect(inspector.getByText(/How Cloud9 punishes it|Fix before next match/).first()).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("slicing by side, window and category updates the map KPIs", async ({ page }) => {
    await page.goto("/");
    const kpi = page.getByText("Casts in slice").locator("..");
    const before = await kpi.innerText();
    await page.getByRole("button", { name: /^Attack/ }).first().click();
    await page.waitForTimeout(500);
    const after = await kpi.innerText();
    expect(after).not.toEqual(before);
    await page.getByRole("button", { name: "0-20s", exact: true }).click();
    await page.waitForTimeout(400);
    await expect(page.locator("aside").first()).toContainText("0-20s");
  });

  test("utility, sniper and self-scout tabs render real profiles", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("tab", { name: "Utility" }).click();
    await expect(page.getByText("Placeable utility priority")).toBeVisible();
    await expect(page.getByText("Placement zones")).toBeVisible();
    await page.getByRole("button", { name: "Inferred landing" }).click();
    await expect(page.getByText("INFERRED LANDINGS", { exact: true })).toBeVisible();

    await page.getByRole("tab", { name: "Sniper" }).click();
    await expect(page.getByText("Sniper holders & buy rate")).toBeVisible();
    await expect(page.getByText("Hold timing windows").or(page.getByText(/No sniper/))).toBeVisible();

    await page.getByRole("tab", { name: "Self-scout" }).click();
    await expect(page.getByText("Cloud9 self-scout").first()).toBeVisible();
    await expect(page.getByText(/predictable|readable/i).first()).toBeVisible();
  });

  test("AI analyst returns a grounded answer with evidence citations", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("tab", { name: "AI Analyst" }).click();
    await page.getByRole("button", { name: /most repeated utility setup/i }).click();
    const panel = page.locator("aside").last();
    await expect(panel.getByText(/EVIDENCE · GROUNDED|LLM · GROUNDED/)).toBeVisible({ timeout: 30_000 });
    await expect(panel.getByText("Evidence citations")).toBeVisible();
    await expect(panel.getByText(/95% CI|rounds/i).first()).toBeVisible();
  });
  test("shows deterministic evidence coverage", async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto("/");
    const summary = page.getByTestId("coverage-summary");
    await expect(summary).toBeVisible();
    await expect(summary).toContainText(/Evidence coverage/i);
    await expect(summary).toContainText(/1,484 of 2,361/);
    expect(errors).toEqual([]);
  });
});

test.describe("Coach Mode guided flow", () => {
  test("pick matchup → read tendencies → counter blueprint", async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto("/");
    await page.getByRole("button", { name: /Coach Mode/i }).first().click();
    await expect(page.getByText("Who are we preparing for?")).toBeVisible();

    // Step 1: switch opponent and map.
    await page.getByRole("button", { name: /MIBR/ }).first().click();
    await page.getByRole("button", { name: "Fracture", exact: true }).click();
    await page.getByRole("button", { name: /Build scouting brief/i }).click();

    // Step 2: three plain-language cards with evidence bars.
    await expect(page.getByText("Step 2 · Top tendencies")).toBeVisible();
    await expect(page.getByText(/So what:/).first()).toBeVisible();
    await expect(page.getByText(/How Cloud9 punishes it/).first()).toBeVisible();

    // Step 3: blueprint with prioritised actions and sample-size check.
    await page.getByRole("button", { name: /Build counter blueprint/i }).click();
    await expect(page.getByText("Step 3 · Counter blueprint")).toBeVisible();
    await expect(page.getByText("Sample-size check")).toBeVisible();
    await expect(page.getByText("P1").first()).toBeVisible();

    await page.getByRole("button", { name: /Copy brief/i }).click();
    await expect(page.getByRole("button", { name: /Copied/i })).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("counter blueprint downloads a Markdown playbook with evidence", async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto("/");
    await page.getByRole("button", { name: /Coach Mode/i }).first().click();
    await expect(page.getByText("Who are we preparing for?")).toBeVisible();
    await page.getByRole("button", { name: /MIBR/ }).first().click();
    await page.getByRole("button", { name: "Fracture", exact: true }).click();
    await page.getByRole("button", { name: /Build scouting brief/i }).click();
    await expect(page.getByText("Step 2 · Top tendencies")).toBeVisible();
    await page.getByRole("button", { name: /Build counter blueprint/i }).click();
    await expect(page.getByText("Step 3 · Counter blueprint")).toBeVisible();

    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download playbook" }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/^stratusgrid-playbook-.*\.md$/);
    const markdown = fs.readFileSync(await download.path(), "utf8");
    expect(markdown).toContain("# StratusGrid counter-strat playbook");
    expect(markdown).toContain("Evidence:");
    expect(errors).toEqual([]);
  });
});

test.describe("Sandbox and supporting routes", () => {
  test("synthetic sandbox is clearly labelled and links back to real data", async ({ page }) => {
    await page.goto("/war-room");
    await expect(page.getByText("Synthetic sandbox")).toBeVisible();
    await expect(page.getByRole("link", { name: /Official GRID scouting room/i })).toBeVisible();
    await expect(page.getByText(/Pro scrim|SANDBOX/i).first()).toBeVisible();
  });

  test("coach dossier and AI workflow pages render", async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto("/dossier");
    await expect(page.getByText("Executive Brief").first()).toBeVisible();
    await page.goto("/ai-workflow");
    await expect(page.getByText(/Evidence first/i).first()).toBeVisible();
    expect(errors).toEqual([]);
  });
});
