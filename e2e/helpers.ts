import type { Page } from "@playwright/test";

/**
 * Go to a workspace section with in-app navigation. The demo keeps its data in
 * memory, so a full page load (page.goto) would reset it.
 */
export async function openSection(page: Page, label: string) {
  const menu = page.getByRole("button", { name: "Open navigation" });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole("navigation", { name: "Workspace" }).getByRole("link", { name: label, exact: true }).first().click();
}
