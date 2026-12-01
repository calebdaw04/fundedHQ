"use client";

import { useDemo } from "@/lib/demo/store";

export function DemoResetButton({ icon }: { icon: React.ReactNode }) {
  const { dispatch } = useDemo();
  return (
    <button type="button" onClick={() => dispatch({ type: "reset" })} className="inline-flex items-center gap-1 hover:underline">
      {icon} Reset demo
    </button>
  );
}
