import { expect, test } from "@playwright/test";

test.describe("landing page", () => {
  test("shows the hero, calls to action and simulated-data label", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1, name: "Every prop firm. Every account. One dashboard." })).toBeVisible();
    await expect(page.getByRole("link", { name: /Start Tracking for Free/ }).first()).toBeVisible();
    await expect(page.getByRole("link", { name: "Explore Interactive Demo" }).first()).toBeVisible();
    await expect(page.getByText(/Simulated data/).first()).toBeVisible();
  });

  test("lists firms without claiming integrations", async ({ page }) => {
    await page.goto("/#firms");
    const table = page.locator("#firms table");
    await expect(table.getByText("Apex Trader Funding")).toBeVisible();
    await expect(table.getByText("Not available").first()).toBeVisible();
    await expect(page.getByText(/not affiliated with/).first()).toBeVisible();
  });

  test("shows the three plans", async ({ page }) => {
    await page.goto("/#pricing");
    for (const price of ["$0", "$29.99", "$59.99"]) await expect(page.locator("#pricing").getByText(price)).toBeVisible();
  });

  test("legal pages load", async ({ page }) => {
    for (const path of ["/privacy", "/terms", "/disclaimer"]) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    }
  });

  test("auth pages load with email and password fields", async ({ page }) => {
    for (const path of ["/login", "/signup"]) {
      await page.goto(path);
      await expect(page.getByLabel("Email")).toBeVisible();
      await expect(page.getByLabel("Password", { exact: true })).toBeVisible();
    }
    await page.goto("/forgot-password");
    await expect(page.getByLabel("Email")).toBeVisible();
  });

  test("the app and onboarding are not reachable signed out", async ({ page }) => {
    for (const path of ["/app", "/app/accounts", "/onboarding"]) {
      await page.goto(path);
      await expect(page).toHaveURL(/\/login/);
    }
  });
});
