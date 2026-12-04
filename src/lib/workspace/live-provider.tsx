"use client";

import * as React from "react";
import { localToday } from "@/lib/utils";
import { deriveAccount, type Account, type Expense, type ReceivedPayout } from "@/lib/demo/model";
import type { WarningLevels } from "@/lib/engine";
import type { RuleTemplate } from "@/lib/rules/template";
import { entitlementsFor, type PlanTier } from "@/lib/billing/plans";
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
import { addExpenseAction, deleteExpenseAction, importReceiptsAction,
  deleteReceivedPayoutAction, importCsvAction, updateExpenseAction } from "@/app/app/data-actions";
import { deleteNotificationAction, markNotificationsReadAction, updateNotificationPrefsAction } from "@/app/app/notification-actions";
import type { AppNotification, NotificationPrefs } from "@/lib/notifications/types";

const noopSubscribe = () => () => {};

/**
 * Workspace backed by the signed-in user's saved data. The server layout loads
 * the data; actions save through Server Actions, which revalidate the layout so
 * fresh data arrives without a full reload.
 */
export function LiveWorkspaceProvider({
  accounts,
  expenses,
  receivedPayouts = [],
  warningLevels,
  ruleTemplates,
  canEditRules,
  subscription,
  notifications,
  notificationPrefs,
  emailAvailable,
  children,
}: {
  accounts: Account[];
  expenses: Expense[];
  receivedPayouts?: ReceivedPayout[];
  warningLevels: WarningLevels;
  ruleTemplates: RuleTemplate[];
  canEditRules: boolean;
  /** Plain data from the server; entitlements are worked out here. */
  subscription: { plan: PlanTier; status: string | null };
  notifications: AppNotification[];
  notificationPrefs: NotificationPrefs;
  emailAvailable: boolean;
  children: React.ReactNode;
}) {
  // Today's date in the user's time zone; empty during server rendering.
  const today = React.useSyncExternalStore(noopSubscribe, localToday, () => "");
  const derived = React.useMemo(() => (today ? accounts.map((a) => deriveAccount(a, today, warningLevels)) : []), [accounts, today, warningLevels]);

  const entitlements = React.useMemo(() => entitlementsFor(subscription, canEditRules), [subscription, canEditRules]);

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
      removeReceivedPayout: (id) => deleteReceivedPayoutAction(id),
      importCsv: (id, payload) => importCsvAction(id, payload),
      importReceipts: (items) => importReceiptsAction(items),
      markNotificationsRead: (ids) => markNotificationsReadAction(ids),
      deleteNotification: (id) => deleteNotificationAction(id),
      updateNotificationPrefs: (p) => updateNotificationPrefsAction(p),
    }),
    [],
  );

  const value: Workspace = { mode: "live", ready: today !== "", today, accounts, derived, expenses, receivedPayouts, ruleTemplates, canEditRules, warningLevels, entitlements, notifications, notificationPrefs, emailAvailable, basePath: "/app", actions };
  return <WorkspaceProvider value={value}>{children}</WorkspaceProvider>;
}
