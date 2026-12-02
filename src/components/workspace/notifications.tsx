"use client";

import * as React from "react";
import Link from "next/link";
import { CheckCheck, Trash2 } from "lucide-react";
import { useWorkspace } from "@/lib/workspace/context";
import { NOTIFICATION_TYPES, typeEnabled, type NotificationType } from "@/lib/notifications/rules";
import type { NotificationPrefs } from "@/lib/notifications/types";
import { Button } from "@/components/ui/button";
import { Badge, Card, CardBody, CardHeader, CardTitle } from "@/components/ui/primitives";
import { EmptyState, PageHeader } from "@/components/app/page-header";
import { cn, shortDate } from "@/lib/utils";

const TONE: Partial<Record<NotificationType, "loss" | "warn" | "accent" | "neutral">> = {
  account_breached: "loss",
  drawdown_high_risk: "loss",
  daily_loss_near: "warn",
  drawdown_caution: "warn",
  consistency_exceeds: "warn",
  payout_eligible: "accent",
  evaluation_passed: "accent",
};
const LABEL = Object.fromEntries(NOTIFICATION_TYPES.map((t) => [t.type, t.label])) as Record<string, string>;

export function NotificationsView() {
  const { notifications, notificationPrefs, emailAvailable, actions, mode, basePath } = useWorkspace();
  const [filter, setFilter] = React.useState<"unread" | "all">("all");
  const [error, setError] = React.useState<string | null>(null);
  const shown = notifications.filter((n) => filter === "all" || !n.read);
  const unread = notifications.filter((n) => !n.read).length;

  async function run(p: Promise<{ ok: boolean; error?: string }>) {
    const r = await p;
    setError(r.ok ? null : r.error ?? "Something went wrong.");
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Notifications"
        description="Alerts worked out from the data you’ve recorded: drawdown and daily-loss proximity, estimated payout eligibility, consistency, out-of-date accounts and rule updates. Estimates only — your firm’s dashboard always takes priority."
        actions={unread ? <Button variant="secondary" size="sm" className="h-9" onClick={() => void run(actions.markNotificationsRead("all"))}><CheckCheck /> Mark all read</Button> : null}
      />
      {error ? <p role="alert" className="rounded-md border border-loss/30 bg-loss/10 px-3 py-2 text-sm text-loss">{error}</p> : null}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader>
            <CardTitle>{unread ? `${unread} unread` : "All caught up"}</CardTitle>
            <div className="flex gap-1 text-xs" role="radiogroup" aria-label="Show">
              {(["all", "unread"] as const).map((f) => (
                <button key={f} type="button" role="radio" aria-checked={filter === f} onClick={() => setFilter(f)} className={cn("rounded px-2 py-1", filter === f ? "bg-card-hover text-fg" : "text-muted")}>{f === "all" ? "All" : "Unread"}</button>
              ))}
            </div>
          </CardHeader>
          {shown.length === 0 ? (
            <CardBody><EmptyState title="Nothing here" body={filter === "unread" ? "You’ve read everything." : "Alerts appear here when an account needs attention."} /></CardBody>
          ) : (
            <ul className="divide-y divide-line">
              {shown.map((n) => (
                <li key={n.id} className={cn("flex gap-3 px-4 py-3", !n.read && "bg-accent/[0.04]")}>
                  <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", n.read ? "bg-transparent" : "bg-accent")} aria-hidden />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={cn("text-sm", !n.read && "font-medium")}>{n.title}</span>
                      <Badge tone={TONE[n.type as NotificationType] ?? "neutral"}>{LABEL[n.type] ?? n.type}</Badge>
                    </div>
                    <p className="mt-0.5 text-sm text-muted">{n.body}</p>
                    <div className="mt-1 flex gap-3 text-[11px] text-subtle">
                      <span>{shortDate(n.createdAt.slice(0, 10))}</span>
                      {n.accountId ? <Link href={`${basePath}/accounts`} className="underline">My Accounts</Link> : null}
                      {!n.read ? <button type="button" className="underline" onClick={() => void run(actions.markNotificationsRead([n.id]))}>Mark read</button> : null}
                    </div>
                  </div>
                  <Button variant="ghost" size="icon" aria-label={`Delete “${n.title}”`} onClick={() => void run(actions.deleteNotification(n.id))}><Trash2 /></Button>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Preferences key={JSON.stringify(notificationPrefs)} initial={notificationPrefs} emailAvailable={emailAvailable} demo={mode === "demo"} onSave={(p) => actions.updateNotificationPrefs(p)} />
      </div>
    </div>
  );
}

function Preferences({ initial, emailAvailable, demo, onSave }: { initial: NotificationPrefs; emailAvailable: boolean; demo: boolean; onSave: (p: NotificationPrefs) => Promise<{ ok: boolean; error?: string; message?: string }> }) {
  const [p, setP] = React.useState<NotificationPrefs>(initial);
  const [status, setStatus] = React.useState<{ ok: boolean; text: string } | null>(null);
  const [saving, setSaving] = React.useState(false);
  async function save() {
    setSaving(true);
    const r = await onSave(p);
    setSaving(false);
    setStatus(r.ok ? { ok: true, text: "Saved." } : { ok: false, text: r.error ?? "Couldn’t save." });
  }
  return (
    <Card className="h-fit">
      <CardHeader><CardTitle>What you’re told about</CardTitle></CardHeader>
      <CardBody className="space-y-4 text-sm">
        <div className="space-y-2">
          <label className="flex items-center gap-2"><input type="checkbox" checked={p.inApp} onChange={(e) => setP({ ...p, inApp: e.target.checked })} /> Show alerts in FundedHQ</label>
          <label className={cn("flex items-center gap-2", !emailAvailable && "text-subtle")}>
            <input type="checkbox" checked={p.email} disabled={!emailAvailable && !p.email} onChange={(e) => setP({ ...p, email: e.target.checked })} /> Email me new alerts (one digest at a time)
          </label>
          {!emailAvailable ? <p className="text-[11px] text-subtle">{demo ? "Emails aren’t sent from the demo." : "Email isn’t set up on this server yet."}</p> : null}
        </div>
        <fieldset className="space-y-2 border-t border-line pt-3">
          <legend className="sr-only">Alert types</legend>
          {NOTIFICATION_TYPES.map((t) => (
            <label key={t.type} className="flex items-start gap-2">
              <input type="checkbox" className="mt-1" checked={typeEnabled(p.types, t.type)} onChange={(e) => setP({ ...p, types: { ...p.types, [t.type]: e.target.checked } })} />
              <span><span className="text-fg">{t.label}</span><span className="block text-[11px] text-subtle">{t.description}</span></span>
            </label>
          ))}
        </fieldset>
        {status ? <p role={status.ok ? "status" : "alert"} className={status.ok ? "text-accent" : "text-loss"}>{status.text}</p> : null}
        <Button onClick={() => void save()} disabled={saving}>{saving ? "Saving…" : "Save"}</Button>
      </CardBody>
    </Card>
  );
}
