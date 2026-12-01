import { expect, test } from "@playwright/test";

test.describe("notifications and billing (demo)", () => {
  test("notifications list alerts, mark read and respect type switches", async ({ page }) => {
    await page.goto("/demo/notifications");
    await expect(page.getByRole("heading", { name: "Notifications" })).toBeVisible();
    await expect(page.getByText(/unread/).first()).toBeVisible();
    await page.getByRole("button", { name: "Mark all read" }).click();
    await expect(page.getByText("All caught up")).toBeVisible();
    await page.getByLabel(/Consistency rule/).uncheck();
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText(/consistency above the limit/)).toHaveCount(0);
  });

  test("the demo has every feature and no upgrade prompts", async ({ page }) => {
    await page.goto("/demo/analytics");
    await expect(page.getByText("Day win rate")).toBeVisible();
    await expect(page.getByText(/is part of (Pro|Elite)/)).toHaveCount(0);
  });

  test("the Stripe webhook rejects unsigned requests", async ({ request }) => {
    const res = await request.post("/api/stripe/webhook", { data: { type: "customer.subscription.updated" } });
    expect([400, 503]).toContain(res.status());
  });

  test("the alert job needs its secret", async ({ request }) => {
    const res = await request.get("/api/cron/notifications");
    expect(res.status()).toBe(401);
  });
});
