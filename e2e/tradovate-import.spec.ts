import { expect, test } from "@playwright/test";

const FILE = [
  "symbol,_priceFormat,_priceFormatType,_tickSize,buyFillId,sellFillId,qty,buyPrice,sellPrice,pnl,boughtTimestamp,soldTimestamp,duration",
  "MNQZ6,-2,0,0.25,111,112,2,21000.25,21010.25,$40.00,11/20/2026 09:31:05,11/20/2026 09:35:10,4min 5sec",
  "MNQZ6,-2,0,0.25,114,113,1,21020.00,21012.50,$(15.00),11/20/2026 10:02:00,11/20/2026 10:00:30,1min 30sec",
].join("\n");

test("a Tradovate Performance export is recognised and filled in automatically (demo)", async ({ page }) => {
  await page.goto("/demo/import");
  await page.getByLabel("CSV file").setInputFiles({ name: "Performance.csv", mimeType: "text/csv", buffer: Buffer.from(FILE) });
  await expect(page.getByText(/Recognised a Tradovate Performance export/)).toBeVisible();
  // The required columns are already chosen: Close date, Symbol and P&L.
  for (const [label, value] of [[/^Date(?! format)/, "0"], [/^Symbol/, "1"], [/^P&L/, "4"]] as const) {
    await expect(page.getByRole("combobox", { name: label })).toHaveValue(value);
  }
});
