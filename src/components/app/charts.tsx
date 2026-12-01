"use client";

import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatCents } from "@/lib/engine";
import { shortDate } from "@/lib/utils";

const AXIS = { stroke: "#64748B", fontSize: 11, tickLine: false, axisLine: false } as const;

function TooltipBox({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-md border border-line bg-bg-2 px-2.5 py-1.5 text-xs shadow-lg">
      <div className="text-subtle">{label}</div>
      <div className={value < 0 ? "num text-loss" : "num text-fg"}>{formatCents(value, { signed: true })}</div>
    </div>
  );
}

export function CumulativeChart({ data, height = 220 }: { data: { date: string; value: number }[]; height?: number }) {
  if (data.length < 2) return <EmptyChart height={height} />;
  const last = data.at(-1)!.value;
  const color = last < 0 ? "#F87171" : "#34D399";
  return (
    <ResponsiveContainer width="100%" height={height}>
      <AreaChart data={data} margin={{ top: 8, right: 4, bottom: 0, left: 4 }}>
        <defs>
          <linearGradient id="cumFill" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity={0.22} />
            <stop offset="100%" stopColor={color} stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid stroke="#252B36" vertical={false} />
        <XAxis dataKey="date" tickFormatter={shortDate} minTickGap={32} {...AXIS} />
        <YAxis tickFormatter={(v: number) => formatCents(v, { whole: true })} width={64} {...AXIS} />
        <ReferenceLine y={0} stroke="#323A48" />
        <Tooltip
          cursor={{ stroke: "#323A48" }}
          content={({ active, payload }) =>
            active && payload?.[0] ? <TooltipBox label={shortDate(String(payload[0].payload.date))} value={Number(payload[0].value)} /> : null
          }
        />
        <Area type="monotone" dataKey="value" stroke={color} strokeWidth={1.75} fill="url(#cumFill)" isAnimationActive={false} />
      </AreaChart>
    </ResponsiveContainer>
  );
}

export function DailyPnlChart({ data, height = 200 }: { data: { date: string; pnl: number }[]; height?: number }) {
  if (data.length === 0) return <EmptyChart height={height} />;
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} margin={{ top: 8, right: 4, bottom: 0, left: 4 }}>
        <CartesianGrid stroke="#252B36" vertical={false} />
        <XAxis dataKey="date" tickFormatter={shortDate} minTickGap={32} {...AXIS} />
        <YAxis tickFormatter={(v: number) => formatCents(v, { whole: true })} width={64} {...AXIS} />
        <ReferenceLine y={0} stroke="#323A48" />
        <Tooltip
          cursor={{ fill: "#1A202B" }}
          content={({ active, payload }) =>
            active && payload?.[0] ? <TooltipBox label={shortDate(String(payload[0].payload.date))} value={Number(payload[0].value)} /> : null
          }
        />
        <Bar dataKey="pnl" radius={[2, 2, 0, 0]} isAnimationActive={false}>
          {data.map((d) => (
            <Cell key={d.date} fill={d.pnl < 0 ? "#F87171" : "#34D399"} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

function EmptyChart({ height }: { height: number }) {
  return (
    <div className="grid place-items-center rounded-md border border-dashed border-line text-xs text-subtle" style={{ height }}>
      Not enough trading days in this range yet
    </div>
  );
}
