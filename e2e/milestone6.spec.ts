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

test.describe("layout on small screens", () => {
  for (const path of ["/demo", "/demo/accounts", "/demo/expenses", "/demo/calendar", "/demo/analytics", "/demo/rules", "/demo/payouts", "/demo/risk"]) {
    test(`${path} doesn't scroll sideways`, async ({ page }) => {
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      const overflow = await page.evaluate(() => {
        const width = document.documentElement.clientWidth;
        const wide: string[] = [];
        if (document.documentElement.scrollWidth > width + 1) {
          for (const el of Array.from(document.querySelectorAll<HTMLElement>("body *"))) {
            const r = el.getBoundingClientRect();
            const parent = el.parentElement?.getBoundingClientRect();
            // Report the outermost element that sticks out past the screen edge.
            if (r.right > width + 1 && (!parent || parent.right <= width + 1)) {
              const cs = getComputedStyle(el);
              wide.push(`${el.tagName.toLowerCase()}.${String(el.className).slice(0, 80)} right=${Math.round(r.right)} position=${cs.position} text=${(el.textContent ?? "").trim().slice(0, 40)}`);
            }
          }
        }
        const chain: string[] = [];
        let n: HTMLElement | null = document.querySelector("table");
        while (n) {
          const r = n.getBoundingClientRect();
          chain.push(`${n.tagName.toLowerCase()} l=${Math.round(r.left)} r=${Math.round(r.right)} ox=${getComputedStyle(n).overflowX} sw=${n.scrollWidth} cw=${n.clientWidth}`);
          n = n.parentElement;
        }
        return { width, scrollWidth: document.documentElement.scrollWidth, vv: window.visualViewport?.width, inner: window.innerWidth, wide: wide.slice(0, 8), chain };
      });
      expect(overflow.scrollWidth, JSON.stringify(overflow, null, 2)).toBeLessThanOrEqual(overflow.width + 1);
    });
  }
});

test.describe("Tradovate connection (switched off without credentials)", () => {
  test("connect and callback don't start anything until Tradovate is configured", async ({ request }) => {
    for (const path of ["/api/integrations/tradovate/connect", "/api/integrations/tradovate/callback?code=x&state=y"]) {
      const res = await request.get(path, { maxRedirects: 0 });
      expect(res.status()).toBeGreaterThanOrEqual(300);
      expect(res.status()).toBeLessThan(400);
      expect(res.headers()["location"]).toContain("tradovate=unavailable");
    }
  });
  test("the scheduled sync needs the cron secret", async ({ request }) => {
    const res = await request.get("/api/cron/integrations");
    expect(res.status()).toBe(401);
  });
});

test.describe("forwarded firm emails (switched off without Resend receiving)", () => {
  test("the webhook refuses requests until it's set up and signed", async ({ request }) => {
    const res = await request.post("/api/inbound/email", { data: { type: "email.received", data: { email_id: "x" } } });
    expect([401, 503]).toContain(res.status());
  });
});
