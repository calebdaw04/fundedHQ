import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { site } from "@/lib/site";

const groups: { title: string; links: [label: string, href: string][] }[] = [
  { title: "Product", links: [["Features", "/#features"], ["Supported firms", "/#firms"], ["Pricing", "/#pricing"], ["Demo", "/demo"]] },
  { title: "Company", links: [["FAQ", "/#faq"], ["Log in", "/login"], ["Get started", "/signup"], ["Contact", `mailto:${site.supportEmail}`]] },
  { title: "Legal", links: [["Privacy policy", "/privacy"], ["Terms of service", "/terms"], ["Risk disclaimer", "/disclaimer"]] },
];

export function SiteFooter() {
  return (
    <footer className="bg-bg">
      <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
        <div className="grid gap-10 md:grid-cols-[1.4fr_repeat(3,1fr)]">
          <div>
            <Logo />
            <p className="mt-3 max-w-xs text-sm text-muted">{site.slogan}</p>
          </div>
          {groups.map((g) => (
            <div key={g.title}>
              <h3 className="text-xs font-medium uppercase tracking-[0.12em] text-subtle">{g.title}</h3>
              <ul className="mt-3 space-y-2 text-sm">
                {g.links.map(([label, href]) => (
                  <li key={href}>
                    {href.startsWith("mailto:") ? (
                      <a href={href} className="text-muted hover:text-fg">{label}</a>
                    ) : (
                      <Link href={href} className="text-muted hover:text-fg">{label}</Link>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <div className="mt-12 border-t border-line pt-6 text-xs leading-relaxed text-subtle">
          <p>
            FundedHQ is an account-tracking and calculation tool. It is not a broker, does not execute trades and does not provide
            investment, trading, tax or legal advice. All drawdown, payout and consistency figures are estimates based on the rules
            and data you provide; your prop firm’s official rules and systems decide outcomes. Trading futures involves substantial
            risk of loss. FundedHQ is not affiliated with any prop firm or trading platform named on this site.
          </p>
          <p className="mt-3">© {new Date().getFullYear()} {site.name}</p>
        </div>
      </div>
    </footer>
  );
}
