"use client";

import * as React from "react";
import Link from "next/link";
import { ChevronDown, FileUp, Mail, Upload } from "lucide-react";
import { useWorkspace } from "@/lib/workspace/context";
import { formatCents } from "@/lib/engine";
import { EXPENSE_LABEL } from "@/lib/demo/model";
import { existingKeys, previewReceipts, type PreviewRow, type ReceiptPreview } from "@/lib/inbound/import-receipts";
import { FIRM_EMAIL_IDENTITIES } from "@/lib/inbound/parse";
import type { RawMessage } from "@/lib/inbound/mime";
import { Badge, Card, CardBody, CardHeader, CardTitle } from "@/components/ui/primitives";
import { Button } from "@/components/ui/button";
import { shortDate } from "@/lib/utils";

const MAX_BYTES = 750 * 1024 * 1024;

/** Cheap check before parsing: only emails that mention a firm (or a payout service) are read. */
const MENTIONS_FIRM = new RegExp(
  [...FIRM_EMAIL_IDENTITIES.flatMap((f) => f.domains.map((d) => d.replace(/\./g, "\\."))), ...FIRM_EMAIL_IDENTITIES.map((f) => f.names.source), "riseworks", "rise\\.works", "deel\\.com"].join("|"),
  "i",
);

const STATUS: Record<PreviewRow["status"], { label: string; tone: "accent" | "neutral" | "warn" }> = {
  add: { label: "Will add", tone: "accent" },
  duplicate: { label: "Already recorded", tone: "neutral" },
  review: { label: "Needs a look", tone: "warn" },
  skipped: { label: "Newsletter, skipped", tone: "neutral" },
};

type Phase = { step: "idle" } | { step: "reading"; done: number; total: number } | { step: "preview"; preview: ReceiptPreview; files: string } | { step: "saved"; added: number; duplicates: number };

async function readFiles(files: File[], onProgress: (done: number, total: number) => void): Promise<RawMessage[]> {
  const { parseRawEmail, splitMbox } = await import("@/lib/inbound/mime");
  const raws: string[] = [];
  for (const f of files) {
    const text = await f.text();
    if (/\.mbox$/i.test(f.name) || /^From \S+/.test(text.slice(0, 200))) raws.push(...splitMbox(text));
    else raws.push(text);
  }
  const out: RawMessage[] = [];
  for (let i = 0; i < raws.length; i++) {
    const raw = raws[i]!;
    if (MENTIONS_FIRM.test(raw.slice(0, 300_000))) {
      try {
        out.push(await parseRawEmail(raw));
      } catch {
        // Skip an email that can't be read.
      }
    }
    if (i % 25 === 0) {
      onProgress(i, raws.length);
      await new Promise((r) => setTimeout(r, 0));
    }
  }
  onProgress(raws.length, raws.length);
  return out;
}

export function ImportReceipts({ forwardingHref }: { forwardingHref: string | null }) {
  const { derived, expenses, receivedPayouts, today, actions } = useWorkspace();
  const [phase, setPhase] = React.useState<Phase>({ step: "idle" });
  const [error, setError] = React.useState<string | null>(null);
  const [chosen, setChosen] = React.useState<Set<string>>(new Set());
  const [showOthers, setShowOthers] = React.useState(false);
  const [showHow, setShowHow] = React.useState(false);
  const [dragging, setDragging] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const inputRef = React.useRef<HTMLInputElement>(null);

  async function handleFiles(list: FileList | File[] | null) {
    const files = [...(list ?? [])].filter((f) => /\.(mbox|eml|txt)$/i.test(f.name) || f.type === "message/rfc822");
    setError(null);
    if (!files.length) {
      setError("Choose an .mbox file from Google Takeout or .eml files. If you downloaded a .zip, double-click it first to open it.");
      return;
    }
    if (files.reduce((n, f) => n + f.size, 0) > MAX_BYTES) {
      setError("That export is very large. Export only your “Prop firms” label (see “How do I get this file?”) and try again.");
      return;
    }
    setPhase({ step: "reading", done: 0, total: 0 });
    try {
      const messages = await readFiles(files, (done, total) => setPhase({ step: "reading", done, total }));
      const firmOf = new Map(derived.map((d) => [d.account.id, d.account.firm]));
      const preview = previewReceipts(messages, existingKeys(expenses, receivedPayouts, (id) => firmOf.get(id)), today);
      setChosen(new Set(preview.rows.filter((r) => r.status === "add").map((r) => r.id)));
      setShowOthers(false);
      setPhase({ step: "preview", preview, files: files.map((f) => f.name).join(", ") });
    } catch {
      setPhase({ step: "idle" });
      setError("We couldn’t read that file. Make sure it’s the .mbox file from Google Takeout, or .eml files.");
    }
  }

  async function save(rows: PreviewRow[]) {
    const items = rows.filter((r) => r.status === "add" && chosen.has(r.id) && r.item).map((r) => r.item!);
    if (!items.length) return;
    setSaving(true);
    const r = await actions.importReceipts(items);
    setSaving(false);
    if (!r.ok) return setError(r.error);
    setPhase({ step: "saved", added: r.data?.added ?? items.length, duplicates: r.data?.duplicates ?? 0 });
  }

  return (
    <Card id="import-receipts">
      <CardHeader>
        <div>
          <CardTitle>Add your past receipts</CardTitle>
          <p className="mt-0.5 text-xs text-subtle">Fill in your lifetime fees and payouts from old firm emails, all at once.</p>
        </div>
        {phase.step !== "idle" ? <Button variant="ghost" size="sm" onClick={() => { setPhase({ step: "idle" }); setError(null); }}>Start over</Button> : null}
      </CardHeader>
      <CardBody className="space-y-4 text-sm">
        {phase.step === "idle" ? (
          <>
            <div className="grid gap-3 md:grid-cols-2">
              <div className="rounded-md border border-line bg-bg-2 p-3">
                <div className="flex items-center gap-2 font-medium text-fg"><Mail className="size-4 text-accent" aria-hidden /> Quickest: forward them from Gmail</div>
                <ol className="mt-2 list-decimal space-y-1 pl-5 text-muted">
                  <li>Search Gmail with your firm filter.</li>
                  <li>Tick the box to select the page.</li>
                  <li>⋮ → <strong className="text-fg">Forward as attachment</strong> to your FundedHQ address.</li>
                </ol>
                {forwardingHref ? (
                  <Link href={forwardingHref} className="mt-2 inline-block text-accent underline underline-offset-2">Get your address and filter</Link>
                ) : (
                  <p className="mt-2 text-[12px] text-subtle">Available once you sign up and turn on email forwarding.</p>
                )}
              </div>

              <div
                className={`flex flex-col items-center justify-center rounded-md border border-dashed p-4 text-center transition-colors ${dragging ? "border-accent bg-accent/5" : "border-line-strong bg-bg-2"}`}
                onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
                onDragLeave={() => setDragging(false)}
                onDrop={(e) => { e.preventDefault(); setDragging(false); void handleFiles(e.dataTransfer.files); }}
              >
                <FileUp className="size-6 text-muted" aria-hidden />
                <p className="mt-2 font-medium text-fg">Or upload a Gmail export</p>
                <p className="text-[12px] text-subtle">Drop your .mbox file here (or .eml files)</p>
                <Button variant="secondary" size="sm" className="mt-2" onClick={() => inputRef.current?.click()}><Upload /> Choose file</Button>
                <input ref={inputRef} type="file" accept=".mbox,.eml,message/rfc822" multiple className="sr-only" aria-label="Choose an email export to import" onChange={(e) => { void handleFiles(e.target.files); e.target.value = ""; }} />
              </div>
            </div>

            <div>
              <button type="button" className="flex items-center gap-1 text-[13px] text-muted hover:text-fg" aria-expanded={showHow} onClick={() => setShowHow((v) => !v)}>
                <ChevronDown className={`size-4 transition-transform ${showHow ? "rotate-180" : ""}`} aria-hidden /> How do I get this file?
              </button>
              {showHow ? (
                <ol className="mt-2 list-decimal space-y-1 pl-5 text-muted">
                  <li>In Gmail, search with your firm filter, click <strong className="text-fg">Create filter</strong>, choose <strong className="text-fg">Apply the label</strong> → new label <strong className="text-fg">Prop firms</strong>, tick <strong className="text-fg">Also apply filter to matching conversations</strong>, then <strong className="text-fg">Create filter</strong>.</li>
                  <li>Go to <a href="https://takeout.google.com" target="_blank" rel="noopener noreferrer" className="text-accent underline underline-offset-2">takeout.google.com</a>, click <strong className="text-fg">Deselect all</strong>, tick <strong className="text-fg">Mail</strong>, click <strong className="text-fg">All Mail data included</strong> and choose only <strong className="text-fg">Prop firms</strong>. Then <strong className="text-fg">Next step → Create export</strong>.</li>
                  <li>Google emails you a link, usually within minutes. Download it and double-click the .zip to open it.</li>
                  <li>Drop the <strong className="text-fg">Prop firms.mbox</strong> file (inside Takeout → Mail) into the box above.</li>
                </ol>
              ) : null}
            </div>
            <p className="text-[12px] text-subtle">Your emails are read on this device and never uploaded. Only the firm, date, amount and subject of each receipt are saved, and nothing is saved until you check the list.</p>
          </>
        ) : null}

        {phase.step === "reading" ? (
          <div role="status" aria-live="polite">
            <p className="text-fg">Reading your emails{phase.total ? ` (${phase.done.toLocaleString()} of ${phase.total.toLocaleString()})` : ""}…</p>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-bg-2">
              <div className="h-full bg-accent transition-[width]" style={{ width: phase.total ? `${Math.round((phase.done / phase.total) * 100)}%` : "5%" }} />
            </div>
          </div>
        ) : null}

        {phase.step === "preview" ? <PreviewList preview={phase.preview} chosen={chosen} setChosen={setChosen} showOthers={showOthers} setShowOthers={setShowOthers} saving={saving} onSave={(rows) => void save(rows)} /> : null}

        {phase.step === "saved" ? (
          <div role="status" className="rounded-md border border-accent/30 bg-accent/10 p-3 text-fg">
            <p className="font-medium">Added {phase.added} {phase.added === 1 ? "receipt" : "receipts"} to your expenses and payouts.</p>
            <p className="mt-0.5 text-muted">{phase.duplicates ? `${phase.duplicates} were already recorded and skipped. ` : ""}Your lifetime totals by firm above are up to date.</p>
          </div>
        ) : null}

        {error ? <p role="alert" className="text-loss">{error}</p> : null}
      </CardBody>
    </Card>
  );
}

function PreviewList({
  preview,
  chosen,
  setChosen,
  showOthers,
  setShowOthers,
  saving,
  onSave,
}: {
  preview: ReceiptPreview;
  chosen: Set<string>;
  setChosen: React.Dispatch<React.SetStateAction<Set<string>>>;
  showOthers: boolean;
  setShowOthers: React.Dispatch<React.SetStateAction<boolean>>;
  saving: boolean;
  onSave: (rows: PreviewRow[]) => void;
}) {
  const count = (s: PreviewRow["status"]) => preview.rows.filter((r) => r.status === s).length;
  const toAdd = preview.rows.filter((r) => r.status === "add");
  const picked = toAdd.filter((r) => chosen.has(r.id));
  const fees = picked.filter((r) => r.kind === "fee").reduce((n, r) => n + (r.amount ?? 0), 0);
  const payouts = picked.filter((r) => r.kind === "payout").reduce((n, r) => n + (r.amount ?? 0), 0);
  const shown = showOthers ? preview.rows : preview.rows.filter((r) => r.status === "add" || r.status === "review");

  if (!preview.rows.length) {
    return <p className="text-muted">We didn’t find any prop firm receipts or payouts in that file{preview.otherEmails ? ` (${preview.otherEmails} other emails were ignored)` : ""}. Check it’s your “Prop firms” export.</p>;
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2 text-[12px]">
        <Badge tone="accent">{count("add")} to add</Badge>
        {count("duplicate") ? <Badge>{count("duplicate")} already recorded</Badge> : null}
        {count("skipped") ? <Badge>{count("skipped")} newsletters skipped</Badge> : null}
        {count("review") ? <Badge tone="warn">{count("review")} need a look</Badge> : null}
      </div>

      <div className="max-h-[420px] overflow-auto rounded-md border border-line">
        <table className="w-full text-left text-[13px]">
          <thead className="sticky top-0 bg-card text-[11px] uppercase tracking-wide text-subtle">
            <tr>
              <th className="w-8 px-3 py-2">
                <input
                  type="checkbox"
                  aria-label="Select all receipts to add"
                  checked={toAdd.length > 0 && picked.length === toAdd.length}
                  onChange={(e) => setChosen(e.target.checked ? new Set(toAdd.map((r) => r.id)) : new Set())}
                />
              </th>
              <th className="px-3 py-2">Date</th>
              <th className="px-3 py-2">Firm</th>
              <th className="px-3 py-2">What</th>
              <th className="px-3 py-2 text-right">Amount</th>
              <th className="px-3 py-2">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {shown.map((r) => (
              <tr key={r.id} className={r.status === "add" ? "" : "text-muted"}>
                <td className="px-3 py-2">
                  {r.status === "add" ? (
                    <input
                      type="checkbox"
                      aria-label={`Add ${r.firm} ${r.subject}`}
                      checked={chosen.has(r.id)}
                      onChange={(e) => setChosen((prev) => { const next = new Set(prev); if (e.target.checked) next.add(r.id); else next.delete(r.id); return next; })}
                    />
                  ) : null}
                </td>
                <td className="whitespace-nowrap px-3 py-2">{r.date ? `${shortDate(r.date)} ${r.date.slice(0, 4)}` : "—"}</td>
                <td className="px-3 py-2">{r.firm}</td>
                <td className="max-w-[260px] px-3 py-2">
                  <div className="truncate">{r.kind === "payout" ? "Payout" : r.category ? EXPENSE_LABEL[r.category] : r.subject}</div>
                  {r.status === "review" && r.reason ? <div className="truncate text-[11px] text-warn">{r.reason} · {r.subject}</div> : <div className="truncate text-[11px] text-subtle">{r.subject}</div>}
                </td>
                <td className={`num whitespace-nowrap px-3 py-2 text-right ${r.kind === "payout" && r.amount ? "text-accent" : ""}`}>{r.amount === null ? "—" : `${r.kind === "payout" ? "+" : ""}${formatCents(r.amount)}`}</td>
                <td className="px-3 py-2"><Badge tone={STATUS[r.status].tone}>{STATUS[r.status].label}</Badge></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {count("duplicate") + count("skipped") ? (
        <Button variant="ghost" size="sm" onClick={() => setShowOthers((v) => !v)}>
          {showOthers ? "Hide skipped and already recorded" : `Show ${count("duplicate") + count("skipped")} skipped and already recorded`}
        </Button>
      ) : null}
      {count("review") ? <p className="text-[12px] text-subtle">Emails that need a look aren’t added. If one is a fee or payout, add it with <strong className="text-fg">Add expense</strong>.</p> : null}

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3">
        <p className="text-muted">
          {picked.length ? <>Fees <span className="num text-fg">{formatCents(fees)}</span> · Payouts <span className="num text-accent">{formatCents(payouts)}</span></> : "Nothing selected."}
        </p>
        <Button onClick={() => onSave(toAdd)} disabled={saving || picked.length === 0}>
          {saving ? "Adding…" : `Add ${picked.length} to Expenses`}
        </Button>
      </div>
    </div>
  );
}
