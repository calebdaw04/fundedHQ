"use client";

import * as React from "react";
import { compareDates, DEFAULT_WARNING_LEVELS, type Cents, type DayRecord, type IsoDate } from "@/lib/engine";
import { localToday } from "@/lib/utils";
import { createDemoAccounts, createDemoExpenses, newId } from "./data";
import { deriveAccount, feesByAccount, type Account, type DerivedAccount, type Expense, type ReceivedPayout } from "./model";

import type { ReceiptItem } from "@/lib/inbound/import-receipts";

const EMPTY_RECEIVED: ReceivedPayout[] = [];
import type { ImportPayload } from "@/lib/import/types";
import { createDemoTemplates } from "./rule-templates";
import { PUBLISHED_TEMPLATES } from "@/lib/rules/published-templates.generated";
import { ALL_ACCESS } from "@/lib/billing/plans";
import { computeAlerts, typeEnabled } from "@/lib/notifications/rules";
import type { AppNotification, NotificationPrefs } from "@/lib/notifications/types";

// The fictional demo firm plus the real firms’ published templates (same as the app’s database).
const DEMO_TEMPLATES = [...createDemoTemplates(), ...PUBLISHED_TEMPLATES];
import { WorkspaceProvider, type Workspace, type WorkspaceActions } from "@/lib/workspace/context";
import type { AccountDraft } from "@/lib/validation/account";
import type { ActionResult } from "@/lib/validation/result";

/**
 * In-memory demo workspace. Nothing here is persisted or sent anywhere, so
 * demo activity can never touch real user records.
 */
interface DemoState {
  today: IsoDate;
  accounts: Account[];
  expenses: Expense[];
  /** Cash received outside account ledgers; empty until past receipts are imported. */
  receivedPayouts: ReceivedPayout[];
}

type Action =
  | { type: "add"; template: Omit<Account, "id" | "updatedAt">; count: number }
  | { type: "update"; id: string; template: Omit<Account, "id" | "updatedAt"> }
  | { type: "logDay"; id: string; date: IsoDate; netPnl: Cents }
  | { type: "setBalance"; id: string; date: IsoDate; balance: Cents; currentBalance: Cents }
  | { type: "recordPayout"; id: string; date: IsoDate; grossAmount: Cents; netReceived: Cents | null }
  | { type: "duplicate"; id: string }
  | { type: "archive"; id: string; archived: boolean }
  | { type: "markFailed"; id: string; failed: boolean }
  | { type: "remove"; id: string }
  | { type: "addExpense"; expense: Omit<Expense, "id"> }
  | { type: "updateExpense"; id: string; expense: Omit<Expense, "id"> }
  | { type: "removeExpense"; id: string }
  | { type: "import"; accountId: string; payload: ImportPayload }
  | { type: "importReceipts"; items: ReceiptItem[] }
  | { type: "removeReceived"; id: string }
  | { type: "reset" };

function touch(a: Account): Account {
  return { ...a, updatedAt: new Date().toISOString() };
}

function upsertDay(days: readonly DayRecord[], date: IsoDate, netPnl: Cents): DayRecord[] {
  const rest = days.filter((d) => d.date !== date);
  return [...rest, { date, netPnl, source: "manual" as const }].sort((a, b) => compareDates(a.date, b.date));
}

/**
 * In the demo each date holds one record, so an imported day simply replaces
 * whatever was there (imports outrank manual entries, as in the app).
 */
function mergeImportedDays(days: readonly DayRecord[], payload: ImportPayload): DayRecord[] {
  const imported = new Set(payload.days.map((d) => d.date));
  return [
    ...days.filter((d) => !imported.has(d.date)),
    ...payload.days.map((d) => ({ date: d.date, netPnl: d.netPnl, trades: d.trades, winningTrades: d.winningTrades, source: "csv_import" as const })),
  ].sort((a, b) => compareDates(a.date, b.date));
}

function reducer(state: DemoState, action: Action): DemoState {
  const map = (id: string, fn: (a: Account) => Account) => ({
    ...state,
    accounts: state.accounts.map((a) => (a.id === id ? touch(fn(a)) : a)),
  });
  switch (action.type) {
    case "add": {
      const count = Math.min(50, Math.max(1, Math.floor(action.count)));
      const created = Array.from({ length: count }, (_, i) => ({
        ...action.template,
        id: newId(),
        nickname: count > 1 ? `${action.template.nickname} #${i + 1}` : action.template.nickname,
        identifier: count > 1 ? `${action.template.identifier}-${String(i + 1).padStart(2, "0")}` : action.template.identifier,
        updatedAt: new Date().toISOString(),
      }));
      const fees: Expense[] = action.template.feesPaid > 0
        ? created.map((a) => ({ id: newId(), date: a.purchaseDate || state.today, category: "evaluation_fee", description: `${a.nickname} fees`, amount: action.template.feesPaid, accountId: a.id }))
        : [];
      return { ...state, accounts: [...state.accounts, ...created], expenses: [...state.expenses, ...fees] };
    }
    case "update":
      // Keep the account's history; replace its details and rules.
      return map(action.id, (a) => ({
        ...a,
        ...action.template,
        ledger: { ...a.ledger, startingBalance: action.template.ledger.startingBalance },
        feesPaid: a.feesPaid,
        failed: a.failed,
        archived: a.archived,
        dataSource: a.dataSource,
      }));
    case "logDay":
      return map(action.id, (a) => ({ ...a, dataSource: "manual", ledger: { ...a.ledger, days: upsertDay(a.ledger.days, action.date, action.netPnl) } }));
    case "setBalance": {
      // Record the difference as that day's P&L so the history stays consistent.
      const delta = action.balance - action.currentBalance;
      return map(action.id, (a) => {
        const existing = a.ledger.days.find((d) => d.date === action.date)?.netPnl ?? 0;
        return { ...a, dataSource: "manual", ledger: { ...a.ledger, days: upsertDay(a.ledger.days, action.date, existing + delta) } };
      });
    }
    case "recordPayout":
      return map(action.id, (a) => ({
        ...a,
        ledger: {
          ...a.ledger,
          payouts: [...a.ledger.payouts, { id: newId(), date: action.date, grossAmount: action.grossAmount, netReceived: action.netReceived, deductedFromBalance: true }],
        },
      }));
    case "duplicate": {
      const src = state.accounts.find((a) => a.id === action.id);
      if (!src) return state;
      const copy: Account = {
        ...src,
        id: newId(),
        nickname: `${src.nickname} (copy)`,
        identifier: `${src.identifier}-COPY`,
        ledger: { startingBalance: src.ledger.startingBalance, days: [], payouts: [] },
        failed: false,
        archived: false,
        purchaseDate: state.today,
        updatedAt: new Date().toISOString(),
      };
      return { ...state, accounts: [...state.accounts, copy] };
    }
    case "archive":
      return map(action.id, (a) => ({ ...a, archived: action.archived }));
    case "markFailed":
      return map(action.id, (a) => ({ ...a, failed: action.failed }));
    case "remove":
      // Like the database: the account's expenses stay, unlinked from it.
      return {
        ...state,
        accounts: state.accounts.filter((a) => a.id !== action.id),
        expenses: state.expenses.map((e) => (e.accountId === action.id ? { ...e, accountId: null } : e)),
      };
    case "addExpense":
      return { ...state, expenses: [...state.expenses, { ...action.expense, id: newId() }] };
    case "updateExpense":
      return { ...state, expenses: state.expenses.map((e) => (e.id === action.id ? { ...action.expense, id: e.id } : e)) };
    case "removeExpense":
      return { ...state, expenses: state.expenses.filter((e) => e.id !== action.id) };
    case "importReceipts":
      return {
        ...state,
        expenses: [
          ...state.expenses,
          ...action.items.filter((r) => r.kind === "fee" && r.category).map((r) => ({ id: newId(), date: r.date, category: r.category!, description: (r.vendor ? `${r.firm}: ${r.subject}` : `From email: ${r.subject}`).slice(0, 200), amount: r.amount, accountId: null, firm: r.vendor ? null : r.firm, source: "email" as const })),
        ],
        receivedPayouts: [
          ...state.receivedPayouts,
          ...action.items.filter((r) => r.kind === "payout").map((r) => ({ id: newId(), date: r.date, firm: r.firm, amount: r.amount, source: "email" as const, note: r.subject })),
        ],
      };
    case "removeReceived":
      return { ...state, receivedPayouts: state.receivedPayouts.filter((p) => p.id !== action.id) };
    case "import":
      return map(action.accountId, (a) => ({ ...a, dataSource: "csv_import", ledger: { ...a.ledger, days: mergeImportedDays(a.ledger.days, action.payload) } }));
    case "reset":
      return initialState(state.today);
  }
}

function initialState(today: IsoDate): DemoState {
  const accounts = createDemoAccounts(today);
  return { today, accounts, expenses: createDemoExpenses(today, accounts), receivedPayouts: [] };
}

interface DemoContextValue {
  ready: boolean;
  today: IsoDate;
  accounts: Account[];
  derived: DerivedAccount[];
  expenses: Expense[];
  dispatch: React.Dispatch<Action>;
}

const DemoContext = React.createContext<DemoContextValue | null>(null);

const OK: ActionResult = { ok: true };

/** Turn a validated draft into an in-memory demo account template. */
function draftToTemplate(draft: AccountDraft): Omit<Account, "id" | "updatedAt"> {
  return {
    nickname: draft.nickname,
    identifier: draft.identifier,
    firm: draft.firm,
    plan: draft.plan,
    type: draft.type,
    platform: draft.platform,
    purchaseDate: draft.purchaseDate ?? "",
    activationDate: draft.activationDate,
    accountSize: draft.accountSize,
    ledger: { startingBalance: draft.startingBalance, days: [], payouts: [] },
    drawdownRules: draft.drawdownRules,
    payoutRules: draft.payoutRules,
    profitTarget: draft.profitTarget,
    minTradingDaysToPass: draft.minTradingDaysToPass,
    evaluationConsistency: draft.type === "evaluation" ? (draft.evaluationConsistency ?? null) : null,
    feesPaid: draft.feesPaid,
    ruleVersionId: draft.ruleVersionId ?? null,
    failed: false,
    archived: false,
    notes: draft.notes,
    dataSource: "manual",
  };
}

export function DemoProvider({ children, basePath = "/demo" }: { children: React.ReactNode; basePath?: string }) {
  // Data depends on today's date, so it is created on the client after mount
  // to avoid a server/client mismatch.
  const [state, dispatch] = React.useReducer(
    (s: DemoState | null, a: Action | { type: "init"; today: IsoDate }) =>
      a.type === "init" ? initialState(a.today) : s ? reducer(s, a) : s,
    null,
  );
  React.useEffect(() => {
    dispatch({ type: "init", today: localToday() });
  }, []);

  // An account's fees paid always comes from its fee expenses.
  const accounts = React.useMemo(() => {
    if (!state) return [];
    const fees = feesByAccount(state.expenses, new Set(state.accounts.map((a) => a.id)));
    return state.accounts.map((a) => ({ ...a, feesPaid: fees.get(a.id) ?? 0 }));
  }, [state]);
  const derived = React.useMemo(() => (state ? accounts.map((a) => deriveAccount(a, state.today)) : []), [state, accounts]);

  // Demo notifications are worked out live from the demo accounts and kept in memory.
  const [readIds, setReadIds] = React.useState<ReadonlySet<string>>(new Set());
  const [deletedIds, setDeletedIds] = React.useState<ReadonlySet<string>>(new Set());
  const [prefs, setPrefs] = React.useState<NotificationPrefs>({ inApp: true, email: false, types: {} });
  const notifications: AppNotification[] = React.useMemo(() => {
    if (!state) return [];
    return computeAlerts(derived, DEMO_TEMPLATES, state.today)
      .filter((a) => typeEnabled(prefs.types, a.type) && !deletedIds.has(a.dedupeKey))
      .map((a) => ({ id: a.dedupeKey, type: a.type, title: a.title, body: a.body, accountId: a.accountId, read: readIds.has(a.dedupeKey) || !prefs.inApp, createdAt: `${state.today}T12:00:00Z` }));
  }, [state, derived, readIds, deletedIds, prefs]);
  const notificationsRef = React.useRef(notifications);
  React.useEffect(() => {
    notificationsRef.current = notifications;
  }, [notifications]);

  const derivedRef = React.useRef(derived);
  React.useEffect(() => {
    derivedRef.current = derived;
  }, [derived]);

  const actions: WorkspaceActions = React.useMemo(
    () => ({
      addAccounts: async (draft, count) => (dispatch({ type: "add", template: draftToTemplate(draft), count }), OK),
      updateAccount: async (id, draft) => (dispatch({ type: "update", id, template: draftToTemplate(draft) }), OK),
      logDay: async (id, date, netPnl) => (dispatch({ type: "logDay", id, date, netPnl }), OK),
      setBalance: async (id, date, balance) => {
        const current = derivedRef.current.find((d) => d.account.id === id)?.drawdown.balance ?? balance;
        dispatch({ type: "setBalance", id, date, balance, currentBalance: current });
        return OK;
      },
      recordPayout: async (id, p) => (dispatch({ type: "recordPayout", id, date: p.date, grossAmount: p.grossAmount, netReceived: p.netReceived }), OK),
      duplicate: async (id) => (dispatch({ type: "duplicate", id }), OK),
      setArchived: async (id, archived) => (dispatch({ type: "archive", id, archived }), OK),
      setBreached: async (id, failed) => (dispatch({ type: "markFailed", id, failed }), OK),
      remove: async (id) => (dispatch({ type: "remove", id }), OK),
      addExpense: async (expense) => (dispatch({ type: "addExpense", expense }), OK),
      updateExpense: async (id, expense) => (dispatch({ type: "updateExpense", id, expense }), OK),
      removeExpense: async (id) => (dispatch({ type: "removeExpense", id }), OK),
      removeReceivedPayout: async (id) => (dispatch({ type: "removeReceived", id }), OK),
      importReceipts: async (items) => {
        // Skipping what's already recorded happens in the preview; the demo trusts it.
        dispatch({ type: "importReceipts", items });
        return { ok: true, data: { added: items.length, duplicates: 0 } };
      },
      markNotificationsRead: async (ids) => {
        const list = ids === "all" ? notificationsRef.current.map((n) => n.id) : ids;
        setReadIds((prev) => new Set([...prev, ...list]));
        return OK;
      },
      deleteNotification: async (id) => (setDeletedIds((prev) => new Set([...prev, id])), OK),
      updateNotificationPrefs: async (p) => (setPrefs(p), OK),
      importCsv: async (accountId, payload) => {
        dispatch({ type: "import", accountId, payload });
        return { ok: true, data: { days: payload.days.length, trades: payload.trades.length } };
      },
    }),
    [],
  );

  const value: DemoContextValue = {
    ready: state !== null,
    today: state?.today ?? "",
    accounts,
    derived,
    expenses: state?.expenses ?? [],
    dispatch: dispatch as React.Dispatch<Action>,
  };
  const workspace: Workspace = {
    mode: "demo",
    ready: value.ready,
    today: value.today,
    accounts: value.accounts,
    derived,
    expenses: value.expenses,
    receivedPayouts: state?.receivedPayouts ?? EMPTY_RECEIVED,
    ruleTemplates: DEMO_TEMPLATES,
    notifications,
    notificationPrefs: prefs,
    emailAvailable: false,
    entitlements: ALL_ACCESS,
    canEditRules: false,
    warningLevels: DEFAULT_WARNING_LEVELS,
    basePath,
    actions,
  };
  return (
    <DemoContext.Provider value={value}>
      <WorkspaceProvider value={workspace}>{children}</WorkspaceProvider>
    </DemoContext.Provider>
  );
}

export function useDemo(): DemoContextValue {
  const ctx = React.useContext(DemoContext);
  if (!ctx) throw new Error("useDemo must be used inside <DemoProvider>");
  return ctx;
}

export type { Action as DemoAction };
