import { expect, test } from "@playwright/test";

test.describe("consistency uses each firm's published rule (demo)", () => {
  test("funded Apex uses 50%, the Tradeify Select evaluation uses 40%", async ({ page }) => {
    await page.goto("/demo/consistency");
    await expect(page.getByText("Apex Trader Funding’s published rule")).toBeVisible();
    await expect(page.getByText("50% of total profit").first()).toBeVisible();
    await page.getByRole("combobox", { name: "Account" }).selectOption({ label: "Tradeify 100K evaluation (Evaluation)" });
    await expect(page.getByText("Tradeify’s published rule")).toBeVisible();
    await expect(page.getByRole("combobox", { name: "Evaluation consistency limit" })).toHaveValue("4000");
    // Evaluations are measured against the profit target: 40% of a $6,000 target is $2,400.
    await expect(page.getByText(/Best day can be up to \$2,400\.00 at the \$6,000\.00 target/)).toBeVisible();
    const limit = page.getByRole("combobox", { name: "Firm’s limit" });
    await limit.selectOption({ label: "50%" });
    await expect(page.getByText(/Best day can be up to \$3,000\.00 at the \$6,000\.00 target/)).toBeVisible();
    // The evaluation box in the firm's rule card offers the same choice and stays in step.
    const evalBox = page.getByRole("combobox", { name: "Evaluation consistency limit" });
    await expect(evalBox).toHaveValue("5000");
    await evalBox.selectOption({ label: "40% (standard) of total profit" });
    await expect(limit).toHaveValue("4000");
  });
});

test.describe("consistency in My Accounts (demo)", () => {
  test("picking a firm and plan fills in its consistency rule", async ({ page }) => {
    await page.goto("/demo/accounts");
    await page.getByRole("button", { name: "Add accounts" }).first().click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Prop firm").selectOption("Apex Trader Funding");
    await dialog.getByLabel(/^Plan/).fill("EOD 50K");
    await expect(dialog.getByText(/Apex Trader Funding .* evaluations have no consistency rule/)).toBeVisible();
    await dialog.getByLabel("Prop firm").selectOption("Tradeify");
    await dialog.getByLabel(/^Plan/).fill("Select 50K");
    const limit = dialog.getByRole("combobox", { name: "Consistency limit" });
    await expect(limit.locator("option", { hasText: "40% (standard) of total profit" })).toHaveCount(1);
    await expect(limit.locator("option", { hasText: "30% of total profit" })).toHaveCount(1);
    await expect(limit).toHaveValue("limit-4000");
    await limit.selectOption({ label: "50% of total profit" });
    await expect(limit).toHaveValue("limit-5000");
  });
});
