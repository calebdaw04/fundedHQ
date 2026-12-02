import { expect, test } from "@playwright/test";

test.describe("consistency uses each firm's published rule (demo)", () => {
  test("funded Apex uses 50%, the Tradeify Select evaluation uses 40%", async ({ page }) => {
    await page.goto("/demo/consistency");
    await expect(page.getByText("Apex Trader Funding’s published rule")).toBeVisible();
    await expect(page.getByText("50% of total profit").first()).toBeVisible();
    await page.getByRole("combobox", { name: "Account" }).selectOption({ label: "Tradeify 100K evaluation (Evaluation)" });
    await expect(page.getByText("Tradeify’s published rule")).toBeVisible();
    await expect(page.getByText("40% of total profit").first()).toBeVisible();
    await expect(page.getByText(/30%/)).toHaveCount(0);
  });
});
