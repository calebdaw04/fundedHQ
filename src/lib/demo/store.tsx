"use client";

import * as React from "react";
import { compareDates, type Cents, type DayRecord, type IsoDate } from "@/lib/engine";
import { localToday } from "@/lib/utils";
import { createDemoAccounts, createDemoExpenses, newId, type DemoExpense } from "./data";
import { deriveAccount, type Account, type DerivedAccount } from "./model";

/**
 * In-memory demo workspace. Nothing here is persisted or sent anywhere, so
 * demo activity can never touch real user records.
 */
interface DemoState {
  today: IsoDate;
  accounts: Account[];
  expenses: DemoExpense[];
}

type Action =
  | { type: "add"; template: Omit<Account, "id" | "updatedAt">; count: number }
  | { type: "logDay"; id: string; date: IsoDate; netPnl: Cents }
  | { type: "setBalance"; id: string; date: IsoDate; balance: Cents; currentBalance: Cents }
  | { type: "recordPayout"; id: string; date: IsoDate; grossAmount: Cents; netReceived: Cents | null }
  | { type: "duplicate"; id: string }
  | { type: "archive"; id: string; archived: boolean }
  | { type: "markFailed"; id: string; failed: boolean }
  | { type: "remove"; id: string }
  | { type: "reset" };

function touch(a: Account): Account {
  return { ...a, updatedAt: new Date().toISOString() };
}

function upsertDay(days: readonly DayRecord[], date: IsoDate, netPnl: Cents): DayRecord[] {
  const rest = days.filter((d) => d.date !== date);
  return [...rest, { date, netPnl, source: "manual" as const }].sort((a, b) => compareDates(a.date, b.date));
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
      return { ...state, accounts: [...state.accounts, ...created] };
    }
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
      return { ...state, accounts: state.accounts.filter((a) => a.id !== action.id) };
    case "reset":
      return initialState(state.today);
  }
}

function initialState(today: IsoDate): DemoState {
  return { today, accounts: createDemoAccounts(today), expenses: createDemoExpenses(today) };
}

interface DemoContextValue {
  ready: boolean;
  today: IsoDate;
  accounts: Account[];
  derived: DerivedAccount[];
  expenses: DemoExpense[];
  dispatch: React.Dispatch<Action>;
}

const DemoContext = React.createContext<DemoContextValue | null>(null);

export function DemoProvider({ children }: { children: React.ReactNode }) {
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

  const derived = React.useMemo(
    () => (state ? state.accounts.map((a) => deriveAccount(a, state.today)) : []),
    [state],
  );

  const value: DemoContextValue = {
    ready: state !== null,
    today: state?.today ?? "",
    accounts: state?.accounts ?? [],
    derived,
    expenses: state?.expenses ?? [],
    dispatch: dispatch as React.Dispatch<Action>,
  };
  return <DemoContext.Provider value={value}>{children}</DemoContext.Provider>;
}

export function useDemo(): DemoContextValue {
  const ctx = React.useContext(DemoContext);
  if (!ctx) throw new Error("useDemo must be used inside <DemoProvider>");
  return ctx;
}

export type { Action as DemoAction };
