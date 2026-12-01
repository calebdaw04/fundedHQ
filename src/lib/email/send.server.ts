import "server-only";
import { Resend } from "resend";

export function emailConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM);
}

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** One email listing new alerts. Returns false (and logs) on failure; never throws. */
export async function sendAlertDigest(to: string, items: { title: string; body: string }[], appUrl: string): Promise<boolean> {
  if (!emailConfigured() || !items.length) return false;
  const subject = items.length === 1 ? `FundedHQ: ${items[0]!.title}` : `FundedHQ: ${items.length} new alerts`;
  const text = [
    ...items.map((i) => `• ${i.title}\n  ${i.body}`),
    "",
    `Open FundedHQ: ${appUrl}/app/notifications`,
    "Figures are estimates from the data you’ve recorded. Your prop firm’s dashboard and rules always take priority.",
    `Change which emails you get: ${appUrl}/app/notifications`,
  ].join("\n");
  const html = `<div style="font-family:system-ui,sans-serif;font-size:14px;line-height:1.5;color:#111">
${items.map((i) => `<p><strong>${escape(i.title)}</strong><br>${escape(i.body)}</p>`).join("\n")}
<p><a href="${escape(appUrl)}/app/notifications">Open FundedHQ</a></p>
<p style="color:#666;font-size:12px">Figures are estimates from the data you’ve recorded. Your prop firm’s dashboard and rules always take priority.<br><a href="${escape(appUrl)}/app/notifications">Change which emails you get</a></p>
</div>`;
  try {
    const { error } = await new Resend(process.env.RESEND_API_KEY!).emails.send({ from: process.env.EMAIL_FROM!, to, subject, text, html });
    if (error) {
      console.error("[email] send failed:", error.message);
      return false;
    }
    return true;
  } catch (e) {
    console.error("[email] send failed:", e instanceof Error ? e.message : "unknown");
    return false;
  }
}
