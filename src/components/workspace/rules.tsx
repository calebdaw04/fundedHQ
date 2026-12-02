"use client";

import * as React from "react";
import Link from "next/link";
import { Pencil, Search } from "lucide-react";
import { useWorkspace } from "@/lib/workspace/context";
import { FIRM_OPTIONS } from "@/lib/site";
import { isSameSlot, type RuleTemplate } from "@/lib/rules/template";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader, Input } from "@/components/ui/primitives";
import { PageHeader } from "@/components/app/page-header";
import { appliesTo, RuleTemplateDetails, TemplateHeading, TemplateSource } from "./rule-template-card";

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
  const { ruleTemplates, canEditRules, basePath } = useWorkspace();
  const published = React.useMemo(() => ruleTemplates.filter((t) => t.status === "published"), [ruleTemplates]);
  const firms = React.useMemo(
    () => [...new Set([...FIRM_OPTIONS, ...published.map((t) => t.firmName)])].sort((a, b) => a.localeCompare(b)),
    [published],
  );
  const [query, setQuery] = React.useState("");
  const [selected, setSelected] = React.useState<string | null>(null);

  const q = query.trim().toLowerCase();
  const matches = q ? firms.filter((f) => f.toLowerCase().includes(q)) : [];
  const groups = selected ? groupVersions(published.filter((t) => t.firmName === selected)) : [];
  const countFor = (f: string) => published.filter((t) => t.firmName === f).length;

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (matches.length > 0) setSelected(matches[0]!);
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Firm Rules"
        description="Search for a prop firm to see its rules by plan and account type, each with its source and the date it was checked. FundedHQ never fills in rules it can’t source; anything not on record stays blank."
        actions={canEditRules ? <Button asChild variant="secondary" size="sm" className="h-9"><Link href={`${basePath}/admin/rules`}><Pencil /> Rule editor</Link></Button> : null}
      />

      <form role="search" onSubmit={onSubmit} className="relative max-w-xl">
        <label htmlFor="firm-search" className="sr-only">Search prop firms</label>
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-subtle" aria-hidden />
        <Input
          id="firm-search"
          type="search"
          autoComplete="off"
          placeholder="Search prop firms, e.g. Apex, Topstep, Tradeify"
          value={query}
          onChange={(e) => { setQuery(e.target.value); setSelected(null); }}
          className="h-11 pl-9"
        />
        {q && !selected ? (
          <ul aria-label="Matching firms" className="mt-2 overflow-hidden rounded-lg border border-line bg-card">
            {matches.length === 0 ? (
              <li className="px-3 py-2.5 text-sm text-muted">
                No rules on file for “{query.trim()}”. When you add an account with this firm, enter the rules shown in your firm’s dashboard.
              </li>
            ) : matches.map((f) => (
              <li key={f}>
                <button
                  type="button"
                  onClick={() => { setSelected(f); setQuery(f); }}
                  className="flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left text-sm hover:bg-card-hover"
                >
                  <span>{f}</span>
                  <span className="text-[11px] text-subtle">{countFor(f) ? `${countFor(f)} rule ${countFor(f) === 1 ? "set" : "sets"}` : "No rules on file"}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </form>

      {selected ? (
        <div className="space-y-4">
          <h2 className="text-lg font-semibold">{selected}</h2>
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
        </div>
      ) : null}
    </div>
  );
}
