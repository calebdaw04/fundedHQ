import { expect, test } from "@playwright/test";

test.describe("demo workspace", () => {
  test("overview separates simulated P&L from cash", async ({ page }) => {
    await page.goto("/demo");
    await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();
    await expect(page.getByText(/Simulated trading P&L/)).toBeVisible();
    await expect(page.getByText("Lifetime net cash profit")).toBeVisible();
    await expect(page.getByText(/nothing is saved/)).toBeVisible();
  });

  test("bulk-adds identical accounts", async ({ page }) => {
    await page.goto("/demo/accounts");
    await page.getByRole("button", { name: "Add accounts" }).first().click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Prop firm").fill("Example Futures");
    await dialog.getByLabel("Nickname").fill("Bulk eval");
    await dialog.getByLabel("Number of identical accounts").fill("3");
    await dialog.getByRole("button", { name: "Add accounts" }).click();
    await expect(page.getByText(/Bulk eval #3/)).toBeVisible();
  });

  test("payout scenario calculator reacts to the amount", async ({ page }) => {
    await page.goto("/demo/payouts");
    await expect(page.getByText("Payout scenario calculator")).toBeVisible();
    await page.getByLabel("Hypothetical withdrawal ($)").fill("999999");
    await expect(page.getByText(/at or below its failure threshold|Above the maximum payout/).first()).toBeVisible();
  });

  test("unverifiable accounts say so", async ({ page }) => {
    await page.goto("/demo/payouts");
    await expect(page.getByText("Unable to verify eligibility").first()).toBeVisible();
  });

  test("risk calculator shows a stop-loss caveat", async ({ page }) => {
    await page.goto("/demo/risk");
    await expect(page.getByText(/does not guarantee a maximum loss/)).toBeVisible();
  });

  test("planned sections are labelled as not built", async ({ page }) => {
    await page.goto("/demo/calendar");
    await expect(page.getByText(/Not built yet/)).toBeVisible();
  });
});
