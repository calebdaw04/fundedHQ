import { z } from "zod";
import { IMPORT_LIMITS } from "@/lib/import/types";
import { isoDate } from "./account";

const cents = z.number().int().min(-9e13).max(9e13);
const count = z.number().int().min(0).max(100_000).nullable();
const time = z.string().max(40).nullable();

export const importPayloadSchema = z
  .object({
    fileName: z.string().trim().max(255),
    platform: z.string().trim().max(60),
    kind: z.enum(["daily", "trades"]),
    days: z
      .array(z.object({ date: isoDate, netPnl: cents, trades: count, winningTrades: count }))
      .min(1, "There are no days to import.")
      .max(IMPORT_LIMITS.maxDays, `Import up to ${IMPORT_LIMITS.maxDays} days at a time.`),
    trades: z
      .array(
        z.object({
          externalId: z.string().trim().max(120).nullable(),
          symbol: z.string().trim().min(1).max(30),
          side: z.enum(["long", "short"]).nullable(),
          quantity: z.number().int().min(1).max(1_000_000).nullable(),
          entryTime: time,
          exitTime: time,
          pnl: cents,
          fees: z.number().int().min(0).max(9e13),
          date: isoDate,
        }),
      )
      .max(IMPORT_LIMITS.maxRows, `Import up to ${IMPORT_LIMITS.maxRows} trades at a time.`),
    replaceExisting: z.boolean(),
    rowCount: z.number().int().min(0).max(1_000_000),
  })
  .refine((p) => new Set(p.days.map((d) => d.date)).size === p.days.length, { message: "Each date can appear only once.", path: ["days"] })
  .refine((p) => p.days.every((d) => d.winningTrades === null || d.trades === null || d.winningTrades <= d.trades), {
    message: "Winning trades can’t exceed trades.",
    path: ["days"],
  });
