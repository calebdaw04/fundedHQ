import { SiteHeader } from "./site-header";
import { SiteFooter } from "./site-footer";

export function PageShell({ title, updated, children }: { title: string; updated?: string; children: React.ReactNode }) {
  return (
    <>
      <SiteHeader />
      <main id="main" className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
        <h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
        {updated ? <p className="mt-2 text-sm text-subtle">Last updated {updated}</p> : null}
        <div className="mt-6 rounded-md border border-warn/30 bg-warn/10 px-4 py-3 text-sm text-warn">
          Draft template. Have this reviewed by a qualified lawyer before launch.
        </div>
        <div className="prose-legal mt-8 space-y-6 text-[15px] leading-relaxed text-muted [&_h2]:mt-10 [&_h2]:text-lg [&_h2]:font-semibold [&_h2]:text-fg [&_li]:ml-5 [&_li]:list-disc">
          {children}
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
