import { expect, test } from "@playwright/test";
import { openSection } from "./helpers";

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
    await dialog.getByLabel("Prop firm").selectOption("Topstep");
    await dialog.getByLabel("Nickname").fill("Bulk evaluation");
    await dialog.getByLabel("Number of identical accounts").fill("3");
    await dialog.getByRole("button", { name: "Add accounts" }).click();
    await expect(page.getByText(/Bulk evaluation #3/)).toBeVisible();
  });

  test("payout scenario calculator reacts to the amount", async ({ page }) => {
    await page.goto("/demo/payouts");
    await expect(page.getByText("Payout scenario calculator")).toBeVisible();
    await page.getByLabel("Hypothetical withdrawal ($)").fill("999999");
    await expect(page.getByText(/at or below its failure threshold|Above the maximum payout/).first()).toBeVisible();
  });

  test("payouts show the profit split and the amount received", async ({ page }) => {
    await page.goto("/demo/payouts");
    await expect(page.getByText("Profit split by firm")).toBeVisible();
    await expect(page.getByText("You receive").first()).toBeVisible();
    // Only the firms the trader has accounts with are listed.
    const table = page.locator("table").filter({ hasText: "You keep" });
    await expect(table.getByRole("cell", { name: "Apex Trader Funding" })).toBeVisible();
    await expect(table.getByRole("cell", { name: "Topstep" })).toHaveCount(0);
    await expect(table.getByRole("cell", { name: "Alpha Futures" })).toHaveCount(0);
  });

  test("accounts without payout rules say eligibility can't be verified", async ({ page }) => {
    await page.goto("/demo/accounts");
    await page.getByRole("button", { name: "Add accounts" }).first().click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Prop firm").selectOption("Topstep");
    await dialog.getByLabel("Nickname").fill("No rules yet");
    await dialog.getByLabel("Account type").selectOption("sim_funded");
    // Payout rules start blank (unknown) for new accounts.
    await dialog.getByRole("button", { name: "Add accounts" }).click();
    await expect(page.getByText("No rules yet")).toBeVisible();
    await openSection(page, "Payout Center");
    await expect(page.getByText("Unable to verify eligibility").first()).toBeVisible();
  });

  test("risk calculator shows a stop-loss caveat", async ({ page }) => {
    await page.goto("/demo/risk");
    await expect(page.getByText(/does not guarantee a maximum loss/)).toBeVisible();
  });

  test("breached accounts are hidden from the dashboard but kept in My Accounts", async ({ page }) => {
    await page.goto("/demo");
    await expect(page.getByText("TPT 50K evaluation")).toHaveCount(0);
    await page.goto("/demo/accounts");
    await expect(page.getByText("TPT 50K evaluation")).toHaveCount(0);
    await page.getByLabel(/Show breached/).check();
    await expect(page.getByText("TPT 50K evaluation")).toBeVisible();
  });

  test("My Funded Futures offers only evaluation and funded account types", async ({ page }) => {
    await page.goto("/demo/accounts");
    await page.getByRole("button", { name: "Add accounts" }).first().click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Prop firm").selectOption("My Funded Futures");
    const types = dialog.getByLabel("Account type");
    await expect(types.locator("option")).toHaveText(["Evaluation", "Simulated funded"]);
    await dialog.getByLabel("Prop firm").selectOption("Topstep");
    await expect(types.locator("option", { hasText: "Live funded" })).toHaveCount(1);
  });

  test("firm filter lists the added firms", async ({ page }) => {
    await page.goto("/demo");
    const filter = page.getByLabel("Filter by firm");
    for (const firm of ["Topstep", "Lucid Trading", "Alpha Futures", "FundedNext Futures", "Alpha Funded"]) {
      await expect(filter.locator("option", { hasText: firm })).toHaveCount(1);
    }
  });

  test("billing in the demo shows the plans without taking payment", async ({ page }) => {
    await page.goto("/demo/billing");
    await expect(page.getByText(/The demo includes every feature/)).toBeVisible();
    await expect(page.getByText("$29.99")).toBeVisible();
    await expect(page.getByRole("button", { name: /Choose Pro/ })).toHaveCount(0);
  });
});
