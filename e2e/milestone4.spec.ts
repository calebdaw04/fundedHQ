import { expect, test } from "@playwright/test";

test.describe("calendar, expenses, analytics and CSV import (demo)", () => {
  test("calendar shows the month and a day's breakdown", async ({ page }) => {
    await page.goto("/demo/calendar");
    await expect(page.getByRole("heading", { name: "Trading Calendar" })).toBeVisible();
    await expect(page.getByText("Month P&L")).toBeVisible();
    await page.getByRole("button", { name: "Previous month" }).click();
    const traded = page.getByRole("button", { name: /P&L/ }).first();
    await traded.click();
    await expect(page.getByRole("heading", { name: "Accounts" })).toBeVisible();
  });

  test("adds and deletes an expense", async ({ page }) => {
    await page.goto("/demo/expenses");
    await expect(page.getByText("Net cash profit")).toBeVisible();
    await page.getByRole("button", { name: "Add expense" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Amount ($)").fill("123.45");
    await dialog.getByLabel("Category").selectOption("reset_fee");
    await dialog.getByRole("button", { name: "Add expense" }).click();
    await expect(page.getByRole("cell", { name: "$123.45" })).toBeVisible();
    await page.getByRole("button", { name: /^Delete Reset fees/ }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
    await expect(page.getByRole("cell", { name: "$123.45" })).toHaveCount(0);
    await expect(page.getByText(/doesn’t give tax advice/)).toBeVisible();
  });

  test("expenses show lifetime spend and payouts per prop firm", async ({ page }) => {
    await page.goto("/demo/expenses");
    await expect(page.getByText("Lifetime by prop firm")).toBeVisible();
    await page.getByRole("button", { name: "Show Apex Trader Funding expenses" }).click();
    await expect(page.getByLabel("Filter by prop firm")).toHaveValue("Apex Trader Funding");
    // Only Apex expenses stay in the list.
    await expect(page.locator("#expense-list").getByRole("cell", { name: /^Apex/ }).first()).toBeVisible();
  });

  test("analytics shows performance and cash separately", async ({ page }) => {
    await page.goto("/demo/analytics");
    await expect(page.getByText("Day win rate")).toBeVisible();
    await expect(page.getByText("Profit factor").first()).toBeVisible();
    await expect(page.getByText(/Trading cashflow/)).toBeVisible();
  });

  test("imports a daily CSV, flags bad rows and skips days already imported", async ({ page }) => {
    await page.goto("/demo/import");
    // A select's accessible name includes its chosen option, so match the start of the label.
    await page.getByRole("combobox", { name: /^Account/ }).selectOption({ index: 1 });
    const csv = "Date,Net P&L,Trades\n11/02/2026,$250.00,4\n11/03/2026,(120.50),2\nnot a date,5,1\n";
    await page.getByLabel("CSV file").setInputFiles({ name: "days.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
    await expect(page.getByText("Line 4: “not a date” isn’t a date.")).toBeVisible();
    const importButton = page.getByRole("button", { name: /^Import/ });
    await expect(importButton).toBeDisabled();
    await page.getByLabel("Skip these rows and import the rest").check();
    await importButton.click();
    await expect(page.getByText(/Imported 2 days/)).toBeVisible();
    await page.getByLabel("CSV file").setInputFiles({ name: "days.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
    await expect(page.getByText(/already imported — skipped/).first()).toBeVisible();
  });
});
