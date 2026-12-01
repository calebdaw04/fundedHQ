"use client";

import * as React from "react";
import { localToday } from "@/lib/utils";
import { deriveAccount, type Account, type Expense } from "@/lib/demo/model";
import type { WarningLevels } from "@/lib/engine";
import type { RuleTemplate } from "@/lib/rules/template";
import { WorkspaceProvider, type Workspace, type WorkspaceActions } from "./context";
import {
  addAccountsAction,
  deleteAccountAction,
  duplicateAccountAction,
  logDayAction,
  recordPayoutAction,
  setArchivedAction,
  setBalanceAction,
  setBreachedAction,
  updateAccountAction,
} from "@/app/app/actions";
import { addExpenseAction, deleteExpenseAction, importCsvAction, updateExpenseAction } from "@/app/app/data-actions";

const noopSubscribe = () => () => {};

/**
 * Workspace backed by the signed-in user's saved data. The server layout loads
 * the data; actions save through Server Actions, which revalidate the layout so
 * fresh data arrives without a full reload.
 */
export function LiveWorkspaceProvider({
  accounts,
  expenses,
  warningLevels,
  ruleTemplates,
  canEditRules,
  children,
}: {
  accounts: Account[];
  expenses: Expense[];
  warningLevels: WarningLevels;
  ruleTemplates: RuleTemplate[];
  canEditRules: boolean;
  children: React.ReactNode;
}) {
  // Today's date in the user's time zone; empty during server rendering.
  const today = React.useSyncExternalStore(noopSubscribe, localToday, () => "");
  const derived = React.useMemo(() => (today ? accounts.map((a) => deriveAccount(a, today, warningLevels)) : []), [accounts, today, warningLevels]);

  const actions: WorkspaceActions = React.useMemo(
    () => ({
      addAccounts: (draft, count) => addAccountsAction(draft, count),
      updateAccount: (id, draft) => updateAccountAction(id, draft),
      logDay: (id, date, netPnl) => logDayAction(id, date, netPnl),
      setBalance: (id, date, balance) => setBalanceAction(id, date, balance),
      recordPayout: (id, payout) => recordPayoutAction(id, payout),
      duplicate: (id) => duplicateAccountAction(id),
      setArchived: (id, archived) => setArchivedAction(id, archived),
      setBreached: (id, breached) => setBreachedAction(id, breached),
      remove: (id) => deleteAccountAction(id),
      addExpense: (input) => addExpenseAction(input),
      updateExpense: (id, input) => updateExpenseAction(id, input),
      removeExpense: (id) => deleteExpenseAction(id),
      importCsv: (id, payload) => importCsvAction(id, payload),
    }),
    [],
  );

  const value: Workspace = { mode: "live", ready: today !== "", today, accounts, derived, expenses, ruleTemplates, canEditRules, basePath: "/app", actions };
  return <WorkspaceProvider value={value}>{children}</WorkspaceProvider>;
}
