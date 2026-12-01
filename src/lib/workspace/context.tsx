"use client";

import * as React from "react";
import type { Cents, IsoDate } from "@/lib/engine";
import type { Account, DerivedAccount, Expense } from "@/lib/demo/model";
import type { AccountDraft } from "@/lib/validation/account";
import type { ActionResult } from "@/lib/validation/result";

/** Changes the screens can make. The demo keeps them in memory; the app saves them. */
export interface WorkspaceActions {
  addAccounts(draft: AccountDraft, count: number): Promise<ActionResult>;
  updateAccount(accountId: string, draft: AccountDraft): Promise<ActionResult>;
  logDay(accountId: string, date: IsoDate, netPnl: Cents): Promise<ActionResult>;
  setBalance(accountId: string, date: IsoDate, balance: Cents): Promise<ActionResult>;
  recordPayout(accountId: string, payout: { date: IsoDate; grossAmount: Cents; netReceived: Cents | null }): Promise<ActionResult>;
  duplicate(accountId: string): Promise<ActionResult>;
  setArchived(accountId: string, archived: boolean): Promise<ActionResult>;
  setBreached(accountId: string, breached: boolean): Promise<ActionResult>;
  remove(accountId: string): Promise<ActionResult>;
}

export interface Workspace {
  mode: "demo" | "live";
  /** False until today's date is known on the client (avoids server/client mismatches). */
  ready: boolean;
  today: IsoDate;
  accounts: Account[];
  derived: DerivedAccount[];
  /** Expenses not tied to one account's fees. */
  expenses: Expense[];
  /** "/demo" or "/app": prefix for links between screens. */
  basePath: string;
  actions: WorkspaceActions;
}

const WorkspaceContext = React.createContext<Workspace | null>(null);

export function WorkspaceProvider({ value, children }: { value: Workspace; children: React.ReactNode }) {
  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}

export function useWorkspace(): Workspace {
  const ctx = React.useContext(WorkspaceContext);
  if (!ctx) throw new Error("useWorkspace must be used inside a workspace provider");
  return ctx;
}
