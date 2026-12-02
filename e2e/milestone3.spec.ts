import { expect, test } from "@playwright/test";
import { openSection } from "./helpers";

test.describe("firm rules and templates (demo)", () => {
  test("Firm Rules shows the fictional template with its label and history", async ({ page }) => {
    await page.goto("/demo/rules");
    await expect(page.getByRole("heading", { name: "Firm Rules" })).toBeVisible();
    await expect(page.getByText("Fictional demo template").first()).toBeVisible();
    await expect(page.getByText(/Invented for the demo/).first()).toBeVisible();
    await expect(page.getByText(/Earlier versions/)).toBeVisible();
    await page.getByRole("button", { name: "Alpha Funded" }).click();
    await expect(page.getByText(/No rule templates have been published for Alpha Funded/)).toHaveCount(0);
    await expect(page.getByText("Futures Flex 50K").first()).toBeVisible();
    await expect(page.getByRole("heading", { name: "Consistency rules" }).or(page.getByText("Consistency rules"))).toBeVisible();
    await expect(page.getByText("Published profit splits")).toBeVisible();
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
    await openSection(page, "Firm Rules");
    await expect(page.getByText(/50K template, version 2/)).toBeVisible();
  });

  test("the rule editor isn't available to non-admins", async ({ page }) => {
    const res = await page.goto("/app/admin/rules");
    // Signed out: sent to sign in. Signed-in non-admins get a 404.
    await expect(page).toHaveURL(/\/login|\/app\/admin\/rules/);
    if (page.url().includes("/app/admin/rules")) expect(res?.status()).toBe(404);
  });
});
