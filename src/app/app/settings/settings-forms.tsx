"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader, CardTitle, Field, Input, Select } from "@/components/ui/primitives";
import { FormMessage } from "@/components/auth/fields";
import { deleteUserAction, updateProfileAction } from "./actions";

// A fixed list, so the server and the browser render exactly the same options.
// (Each browser's built-in time zone list differs slightly, which broke page loading.)
const TIME_ZONES: string[] = [
  "America/New_York", "America/Chicago", "America/Denver", "America/Phoenix", "America/Los_Angeles",
  "America/Anchorage", "Pacific/Honolulu", "America/Toronto", "America/Vancouver", "America/Mexico_City",
  "America/Sao_Paulo", "America/Argentina/Buenos_Aires", "America/Bogota", "America/Lima",
  "Europe/London", "Europe/Dublin", "Europe/Lisbon", "Europe/Madrid", "Europe/Paris", "Europe/Amsterdam",
  "Europe/Brussels", "Europe/Berlin", "Europe/Zurich", "Europe/Rome", "Europe/Stockholm", "Europe/Warsaw",
  "Europe/Athens", "Europe/Istanbul", "Europe/Moscow", "Africa/Lagos", "Africa/Cairo", "Africa/Johannesburg",
  "Asia/Dubai", "Asia/Karachi", "Asia/Kolkata", "Asia/Bangkok", "Asia/Singapore", "Asia/Hong_Kong",
  "Asia/Shanghai", "Asia/Tokyo", "Asia/Seoul", "Australia/Perth", "Australia/Sydney", "Pacific/Auckland",
  "UTC",
];

export function SettingsForms({ email, displayName, cautionPct, highRiskPct, timezone }: { email: string; displayName: string; cautionPct: number; highRiskPct: number; timezone: string }) {
  const [profileState, saveProfile, savingProfile] = React.useActionState(updateProfileAction, null);
  const [deleteState, deleteAccount, deleting] = React.useActionState(deleteUserAction, null);
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader><CardTitle>Profile</CardTitle></CardHeader>
        <CardBody>
          <form action={saveProfile} className="space-y-4">
            <Field label="Email"><Input value={email} disabled readOnly /></Field>
            <Field label="Display name"><Input name="displayName" defaultValue={displayName} maxLength={80} /></Field>
            <Field label="Time zone" hint="Used to decide which trading day “today” is for alerts and emails">
              <Select name="timezone" defaultValue={timezone}>
                {(TIME_ZONES.includes(timezone) ? TIME_ZONES : [timezone, ...TIME_ZONES]).map((tz) => <option key={tz} value={tz}>{tz.replace(/_/g, " ")}</option>)}
              </Select>
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Caution at or below (%)" hint="Share of the loss allowance left"><Input name="cautionPct" inputMode="decimal" defaultValue={String(cautionPct)} /></Field>
              <Field label="High risk below (%)"><Input name="highRiskPct" inputMode="decimal" defaultValue={String(highRiskPct)} /></Field>
            </div>
            <FormMessage state={profileState} />
            <Button type="submit" disabled={savingProfile}>{savingProfile ? "Saving…" : "Save"}</Button>
          </form>
        </CardBody>
      </Card>
      <div className="space-y-4">
        <Card>
          <CardHeader><CardTitle>Export your data</CardTitle></CardHeader>
          <CardBody className="space-y-3 text-sm text-muted">
            <p>Download everything FundedHQ stores about you — accounts, daily P&amp;L, payouts and expenses — as a JSON file.</p>
            {/* A plain GET form downloads the file; <Link> would try to navigate to it. */}
            <form method="get" action="/app/settings/export">
              <Button type="submit" variant="secondary">Download my data</Button>
            </form>
          </CardBody>
        </Card>
        <Card className="border-loss/30">
          <CardHeader><CardTitle className="text-loss">Delete your account</CardTitle></CardHeader>
          <CardBody>
            <form action={deleteAccount} className="space-y-3 text-sm text-muted">
              <p>This permanently deletes your login and every account, day, payout and expense you’ve recorded, and cancels any paid subscription. It can’t be undone. Download your data first if you want a copy.</p>
              <Field label="Type DELETE to confirm"><Input name="confirm" autoComplete="off" /></Field>
              <FormMessage state={deleteState} />
              <Button type="submit" variant="danger" disabled={deleting}>{deleting ? "Deleting…" : "Delete my account"}</Button>
            </form>
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
