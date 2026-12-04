"use client";

import * as React from "react";
import type { Cents, IsoDate, WarningLevels } from "@/lib/engine";
import type { Account, DerivedAccount, Expense, ReceivedPayout } from "@/lib/demo/model";
import type { AccountDraft } from "@/lib/validation/account";
import type { ExpenseInput } from "@/lib/validation/expense";
import type { ImportPayload } from "@/lib/import/types";
import type { ReceiptItem } from "@/lib/inbound/import-receipts";
import type { RuleTemplate } from "@/lib/rules/template";
import type { Entitlements } from "@/lib/billing/plans";
import type { AppNotification, NotificationPrefs } from "@/lib/notifications/types";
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
  addExpense(input: ExpenseInput): Promise<ActionResult>;
  updateExpense(expenseId: string, input: ExpenseInput): Promise<ActionResult>;
  removeExpense(expenseId: string): Promise<ActionResult>;
  /** Deletes cash received that was recorded outside an account (e.g. read from a payout email). */
  removeReceivedPayout(id: string): Promise<ActionResult>;
  markNotificationsRead(ids: string[] | "all"): Promise<ActionResult>;
  deleteNotification(id: string): Promise<ActionResult>;
  updateNotificationPrefs(prefs: NotificationPrefs): Promise<ActionResult>;
  /** Save fees and payouts read from past firm emails. Already-recorded ones are skipped. */
  importReceipts(items: ReceiptItem[]): Promise<ActionResult<{ added: number; duplicates: number }>>;
  /** Save a CSV import for one account. Returns how many days and trades were written. */
  importCsv(accountId: string, payload: ImportPayload): Promise<ActionResult<{ days: number; trades: number }>>;
}

export interface Workspace {
  mode: "demo" | "live";
  /** False until today's date is known on the client (avoids server/client mismatches). */
  ready: boolean;
  today: IsoDate;
  accounts: Account[];
  derived: DerivedAccount[];
  /** Every expense, including account fees (linked by accountId). */
  expenses: Expense[];
  /** Cash received from firms outside account ledgers (forwarded payout emails). */
  receivedPayouts: ReceivedPayout[];
  /** Published rule templates (firm rules by plan, type and version). */
  ruleTemplates: RuleTemplate[];
  /** Newest first. */
  notifications: AppNotification[];
  notificationPrefs: NotificationPrefs;
  /** True when the server can send email (Resend configured). */
  emailAvailable: boolean;
  /** What the user's plan includes. The demo has everything. */
  entitlements: Entitlements;
  /** True for admins, who can open the rule editor. */
  canEditRules: boolean;
  /** The user's saved warning levels (Settings); defaults in the demo. */
  warningLevels: WarningLevels;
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
