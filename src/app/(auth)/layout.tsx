import { Logo } from "@/components/brand/logo";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main id="main" className="relative grid min-h-dvh place-items-center px-4 py-12">
      <div className="glow-top pointer-events-none absolute inset-0" aria-hidden />
      <div className="relative w-full max-w-sm">
        <Logo className="mb-6" />
        <div className="rounded-lg border border-line bg-card p-6">{children}</div>
      </div>
    </main>
  );
}
