"use client";

import * as React from "react";
import { consistencyForFirm, type PublishedConsistency } from "@/lib/firm-consistency";
import Link from "next/link";
import { Pencil } from "lucide-react";
import { useWorkspace } from "@/lib/workspace/context";
import { describeSplit } from "@/lib/engine";
import { FIRM_SPLITS } from "@/lib/firm-splits";
import { FIRM_ACCOUNT_TYPES, FIRM_NOTES, FIRM_OPTIONS } from "@/lib/site";
import { TYPE_LABEL } from "@/lib/demo/model";
import { isSameSlot, newerVersion, templateDifferences, type RuleTemplate } from "@/lib/rules/template";
import { Button } from "@/components/ui/button";
import { Badge, Card, CardBody, CardHeader, CardTitle } from "@/components/ui/primitives";
import { PageHeader } from "@/components/app/page-header";
import { appliesTo, RuleTemplateDetails, TemplateHeading, TemplateSource } from "./rule-template-card";
import { cn } from "@/lib/utils";

/** Group a firm's versions by plan and account type; newest version first in each group. */
function groupVersions(templates: RuleTemplate[]): RuleTemplate[][] {
  const groups: RuleTemplate[][] = [];
  for (const t of templates) {
    const g = groups.find((x) => isSameSlot(x[0]!, t));
    if (g) g.push(t);
    else groups.push([t]);
  }
  for (const g of groups) g.sort((a, b) => (a.effectiveDate < b.effectiveDate ? 1 : a.effectiveDate > b.effectiveDate ? -1 : b.version - a.version));
  return groups.sort((a, b) => a[0]!.planName.localeCompare(b[0]!.planName) || a[0]!.accountType.localeCompare(b[0]!.accountType));
}

export function RulesView() {
  const { ready, derived, ruleTemplates, canEditRules, basePath, mode } = useWorkspace();
  const firms = React.useMemo(
    () => [...new Set([...FIRM_OPTIONS, ...ruleTemplates.map((t) => t.firmName), ...derived.map((d) => d.account.firm)])].sort((a, b) => a.localeCompare(b)),
    [ruleTemplates, derived],
  );
  const [firm, setFirm] = React.useState<string | null>(null);
  const selected = firm ?? (mode === "demo" ? ruleTemplates[0]?.firmName ?? firms[0] : firms[0]) ?? "";

  const templates = ruleTemplates.filter((t) => t.firmName === selected && t.status === "published");
  const groups = groupVersions(templates);
  const splits = FIRM_SPLITS.find((f) => f.firm === selected);
  const consistency = consistencyForFirm(selected);
  const note = FIRM_NOTES[selected];
  const types = FIRM_ACCOUNT_TYPES[selected];
  const accounts = derived.filter((d) => d.account.firm === selected && !d.account.archived);
  const countFor = (f: string) => ruleTemplates.filter((t) => t.firmName === f && t.status === "published").length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Firm Rules"
        description="Rule templates by firm, plan and account type, each with its source and the date it was checked. FundedHQ never fills in rules it can’t source; anything not on record stays blank."
        actions={canEditRules ? <Button asChild variant="secondary" size="sm" className="h-9"><Link href={`${basePath}/admin/rules`}><Pencil /> Rule editor</Link></Button> : null}
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[16rem_minmax(0,1fr)]">
        <nav aria-label="Firms" className="h-fit rounded-lg border border-line bg-card p-1">
          <ul>
            {firms.map((f) => (
              <li key={f}>
                <button
                  type="button"
                  onClick={() => setFirm(f)}
                  aria-current={f === selected ? "true" : undefined}
                  className={cn("flex w-full items-center justify-between gap-2 rounded-md px-3 py-2 text-left text-sm hover:bg-card-hover", f === selected && "bg-card-hover font-medium")}
                >
                  <span className="truncate">{f}</span>
                  {countFor(f) ? <span className="text-[11px] text-subtle">{countFor(f)}</span> : null}
                </button>
              </li>
            ))}
          </ul>
        </nav>

        <div className="space-y-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-lg font-semibold">{selected}</h2>
            {types ? <span className="text-xs text-muted">Offers {types.map((t) => TYPE_LABEL[t].toLowerCase()).join(" and ")} accounts</span> : null}
          </div>

          {note ? (
            <div className="rounded-md border border-warn/30 bg-warn/10 px-3 py-2 text-sm text-warn">
              {note.text}
              <div className="mt-1 text-xs text-warn/80">
                Source: {note.sourceUrl ? <a href={note.sourceUrl} target="_blank" rel="noopener noreferrer" className="underline">{note.source}</a> : note.source}
                {note.verifiedOn ? ` · checked ${note.verifiedOn}` : ""}
              </div>
            </div>
          ) : null}

          {groups.length === 0 ? (
            <Card>
              <CardBody className="text-sm text-muted">
                No rule templates have been published for {selected} yet. When you add an account, enter the rules shown in your firm’s dashboard.
              </CardBody>
            </Card>
          ) : (
            groups.map((g) => {
              const [current, ...older] = g;
              return (
                <Card key={`${current!.planName}-${current!.accountType}`}>
                  <CardHeader className="flex-col items-start gap-1">
                    <TemplateHeading t={current!} />
                    <span className="text-xs text-subtle">{appliesTo(current!)}</span>
                  </CardHeader>
                  <CardBody className="space-y-3">
                    <RuleTemplateDetails t={current!} />
                    <TemplateSource t={current!} />
                    {older.length ? (
                      <details>
                        <summary className="cursor-pointer text-xs text-muted">Earlier versions ({older.length})</summary>
                        <div className="mt-3 space-y-4">
                          {older.map((o) => (
                            <div key={o.id} className="rounded-md border border-line p-3">
                              <div className="mb-2 flex flex-wrap items-center gap-2 text-xs"><span className="font-medium">Version {o.version}</span><span className="text-subtle">{appliesTo(o)}</span></div>
                              <RuleTemplateDetails t={o} />
                              <div className="mt-2"><TemplateSource t={o} /></div>
                            </div>
                          ))}
                        </div>
                      </details>
                    ) : null}
                  </CardBody>
                </Card>
              );
            })
          )}

          {consistency ? (
            <Card>
              <CardHeader><CardTitle>Consistency rules</CardTitle><span className="text-xs text-subtle">Checked {consistency.checkedOn}</span></CardHeader>
              <div className="relative overflow-x-auto">
                <table className="w-full min-w-[560px] text-sm">
                  <thead className="border-b border-line text-left text-xs text-subtle">
                    <tr><th className="px-4 py-2 font-medium">Plan</th><th className="px-3 py-2 font-medium">Evaluation</th><th className="px-3 py-2 font-medium">Funded</th></tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {consistency.plans.map((p) => (
                      <tr key={p.plan} className="align-top">
                        <td className="px-4 py-2.5">
                          <div className="font-medium">{p.plan}</div>
                          {p.note ? <div className="mt-0.5 max-w-md text-[11px] text-subtle">{p.note}</div> : null}
                          <a href={p.source.url} target="_blank" rel="noopener noreferrer" className="text-[11px] text-subtle underline">{p.source.label}</a>
                        </td>
                        <td className="px-3 py-2.5">{describeConsistency(p.evaluation)}</td>
                        <td className="px-3 py-2.5">{describeConsistency(p.funded)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          ) : null}

          {splits ? (
            <Card>
              <CardHeader><CardTitle>Published profit splits</CardTitle><Badge tone={splits.source.kind === "official" ? "accent" : "warn"}>{splits.source.kind === "official" ? "Firm’s own page" : "Reported by a third party"}</Badge></CardHeader>
              <CardBody className="space-y-2 text-sm">
                <ul className="divide-y divide-line">
                  {splits.plans.map((p) => (
                    <li key={p.plan} className="flex justify-between gap-3 py-1.5"><span className="text-muted">{p.plan}</span><span className="text-right">{describeSplit(p.schedule)}</span></li>
                  ))}
                </ul>
                {splits.caveat ? <p className="text-xs text-warn">{splits.caveat}</p> : null}
                <p className="text-[11px] text-subtle">
                  Source: <a href={splits.source.url} target="_blank" rel="noopener noreferrer" className="underline">{splits.source.label}</a>
                  {splits.moreSources?.map((s) => <React.Fragment key={s.url}> · <a href={s.url} target="_blank" rel="noopener noreferrer" className="underline">{s.label}</a></React.Fragment>)}
                  {` · checked ${splits.checkedOn}`}
                </p>
              </CardBody>
            </Card>
          ) : null}

          {ready && accounts.length ? (
            <Card>
              <CardHeader><CardTitle>Your {selected} accounts</CardTitle></CardHeader>
              <ul className="divide-y divide-line text-sm">
                {accounts.map((d) => {
                  const pinned = d.account.ruleVersionId ? ruleTemplates.find((t) => t.id === d.account.ruleVersionId) ?? null : null;
                  const newer = pinned ? newerVersion(ruleTemplates, pinned) : null;
                  const diffs = pinned ? templateDifferences(pinned, d.account) : [];
                  return (
                    <li key={d.account.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
                      <div>
                        <div className="font-medium">{d.account.nickname}</div>
                        <div className="text-[11px] text-subtle">
                          {pinned ? `${pinned.planName} template, version ${pinned.version}` : d.account.ruleVersionId ? "Set up from a version that’s no longer published" : "Rules entered by hand"}
                          {diffs.length ? ` · ${diffs.length} value${diffs.length === 1 ? "" : "s"} changed from the template` : ""}
                        </div>
                      </div>
                      {newer ? <Badge tone="warn">Version {newer.version} published — update from the account’s Edit screen</Badge> : null}
                    </li>
                  );
                })}
              </ul>
            </Card>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function describeConsistency(r: PublishedConsistency | null): string {
  if (!r) return "Not published";
  if (r.kind === "none") return "No rule";
  const of = r.basis === "profit_target" ? "of the profit target" : "of total profit";
  if (r.byPayout) return `${r.byPayout.map((t) => `${t.bps / 100}%`).join(" → ")} by payout, ${of}`;
  if (r.options) return `${r.options.map((o) => `${o.bps / 100}%`).join(" or ")} (add-on) ${of}`;
  return `${r.bps / 100}% ${of}`;
}
