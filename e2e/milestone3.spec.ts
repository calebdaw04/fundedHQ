import { expect, test } from "@playwright/test";

test.describe("firm rules and templates (demo)", () => {
  test("Firm Rules search shows a firm's templates with label and history", async ({ page }) => {
    await page.goto("/demo/rules");
    await expect(page.getByRole("heading", { name: "Firm Rules" })).toBeVisible();
    // Nothing is listed until the trader searches.
    await expect(page.getByText("Fictional demo template")).toHaveCount(0);
    await expect(page.getByText("Consistency rules")).toHaveCount(0);
    await expect(page.getByText("Published profit splits")).toHaveCount(0);
    const search = page.getByRole("searchbox", { name: "Search prop firms" });
    await search.fill("demo futures");
    await page.getByRole("button", { name: /Demo Futures Co\. \(fictional\)/ }).click();
    await expect(page.getByText("Fictional demo template").first()).toBeVisible();
    await expect(page.getByText(/Invented for the demo/).first()).toBeVisible();
    await expect(page.getByText(/Earlier versions/)).toBeVisible();
    // Enter picks the first match.
    await search.fill("alpha fun");
    await search.press("Enter");
    await expect(page.getByRole("heading", { name: "Alpha Funded" })).toBeVisible();
    await expect(page.getByText("Futures Flex 50K").first()).toBeVisible();
    // Firms added later are searchable too.
    await search.fill("tradeday");
    await search.press("Enter");
    await expect(page.getByRole("heading", { name: "TradeDay" })).toBeVisible();
    await expect(page.getByText("Fast Pass 50K").first()).toBeVisible();
    // A firm with nothing on file says so instead of inventing rules.
    await search.fill("zzz unknown firm");
    await expect(page.getByText(/No rules on file for “zzz unknown firm”/)).toBeVisible();
  });

  test("adding an account from a template fills its rules and links the version", async ({ page }) => {
    await page.goto("/demo/accounts");
    await page.getByRole("button", { name: "Add accounts" }).first().click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Prop firm").selectOption("Demo Futures Co. (fictional)");
    await dialog.getByLabel(/Rules template/).selectOption({ index: 1 });
    await expect(dialog.getByLabel("Maximum drawdown ($)")).toHaveValue("2000");
    await dialog.getByLabel("Nickname").fill("From template");
    await dialog.getByRole("button", { name: "Add accounts" }).click();
    await expect(page.getByText("From template")).toBeVisible();
    await expect(page.getByText(/50K rules, version 2/)).toBeVisible();
  });

  test("the rule editor isn't available to non-admins", async ({ page }) => {
    const res = await page.goto("/app/admin/rules");
    // Signed out: sent to sign in. Signed-in non-admins get a 404.
    await expect(page).toHaveURL(/\/login|\/app\/admin\/rules/);
    if (page.url().includes("/app/admin/rules")) expect(res?.status()).toBe(404);
  });
});
