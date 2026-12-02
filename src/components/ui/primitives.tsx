import * as React from "react";
import { cn } from "@/lib/utils";

export function Card({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("rounded-lg border border-line bg-card", className)} {...props} />;
}

export function CardHeader({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("flex flex-wrap items-start justify-between gap-3 border-b border-line px-4 py-3", className)} {...props} />;
}

export function CardTitle({ className, ...props }: React.HTMLAttributes<HTMLHeadingElement>) {
  return <h3 className={cn("text-sm font-medium text-fg", className)} {...props} />;
}

export function CardBody({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("p-4", className)} {...props} />;
}

type Tone = "neutral" | "accent" | "warn" | "loss" | "info";
const toneClass: Record<Tone, string> = {
  neutral: "border-line text-muted",
  accent: "border-accent/30 bg-accent/10 text-accent",
  warn: "border-warn/30 bg-warn/10 text-warn",
  loss: "border-loss/30 bg-loss/10 text-loss",
  info: "border-sky-400/30 bg-sky-400/10 text-sky-300",
};

export function Badge({ tone = "neutral", className, ...props }: React.HTMLAttributes<HTMLSpanElement> & { tone?: Tone }) {
  return (
    <span
      className={cn("inline-flex items-center gap-1 rounded-sm border px-1.5 py-0.5 text-[11px] font-medium leading-none", toneClass[tone], className)}
      {...props}
    />
  );
}

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  function Input({ className, ...props }, ref) {
    return (
      <input
        ref={ref}
        className={cn(
          "h-10 w-full rounded-md border border-line bg-bg-2 px-3 text-base text-fg placeholder:text-subtle focus:border-accent/60 focus:outline-none sm:text-sm",
          className,
        )}
        {...props}
      />
    );
  },
);

export const Select = React.forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(
  function Select({ className, ...props }, ref) {
    return (
      <select
        ref={ref}
        className={cn("h-10 w-full rounded-md border border-line bg-bg-2 px-2.5 text-base text-fg focus:border-accent/60 focus:outline-none sm:text-sm", className)}
        {...props}
      />
    );
  },
);

export function Field({ label, hint, children, className }: { label: string; hint?: string; children: React.ReactNode; className?: string }) {
  return (
    <label className={cn("flex flex-col gap-1.5 text-xs text-muted", className)}>
      <span>{label}</span>
      {children}
      {hint ? <span className="text-[11px] text-subtle">{hint}</span> : null}
    </label>
  );
}

export function Meter({ valueBps, tone }: { valueBps: number; tone: "accent" | "warn" | "loss" | "neutral" }) {
  const width = Math.max(0, Math.min(100, valueBps / 100));
  const color = { accent: "bg-accent", warn: "bg-warn", loss: "bg-loss", neutral: "bg-muted" }[tone];
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-line" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(width)}>
      <div className={cn("h-full rounded-full transition-[width] duration-500", color)} style={{ width: `${width}%` }} />
    </div>
  );
}

export function SimulatedLabel({ className, children = "Simulated data" }: { className?: string; children?: React.ReactNode }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-sm border border-warn/30 bg-warn/10 px-1.5 py-0.5 text-[11px] font-medium text-warn", className)}>
      <span className="size-1.5 rounded-full bg-warn" aria-hidden />
      {children}
    </span>
  );
}
