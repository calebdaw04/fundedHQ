import { expect, test } from "@playwright/test";

test.describe("security and operations", () => {
  test("pages send the security headers", async ({ request }) => {
    const res = await request.get("/");
    const h = res.headers();
    expect(h["content-security-policy"]).toContain("frame-ancestors 'none'");
    expect(h["content-security-policy"]).toContain("object-src 'none'");
    expect(h["x-frame-options"]).toBe("DENY");
    expect(h["x-content-type-options"]).toBe("nosniff");
    expect(h["x-powered-by"]).toBeUndefined();
  });

  test("the health check answers without revealing configuration", async ({ request }) => {
    const res = await request.get("/api/health");
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(Object.keys(body).sort()).toEqual(["status", "time"]);
  });

  test("admin pages aren't reachable signed out", async ({ page }) => {
    for (const path of ["/app/admin", "/app/admin/rules"]) {
      await page.goto(path);
      await expect(page).toHaveURL(/\/login/);
    }
  });

  test("another site can't sign you out", async ({ request }) => {
    const res = await request.post("/auth/signout", { headers: { Origin: "https://evil.example" }, maxRedirects: 0 });
    expect(res.status()).toBe(403);
  });

  test("sign-in redirects stay on this site", async ({ page }) => {
    await page.goto("/login?next=//evil.example");
    const next = await page.locator('input[name="next"]').getAttribute("value");
    expect(next?.startsWith("//")).toBe(false);
  });

  test("the demo works under the content security policy", async ({ page }) => {
    const violations: string[] = [];
    page.on("console", (m) => { if (/Content Security Policy/i.test(m.text())) violations.push(m.text()); });
    await page.goto("/demo");
    await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();
    await page.goto("/demo/analytics");
    await expect(page.getByText("Day win rate")).toBeVisible();
    expect(violations).toEqual([]);
  });
});
