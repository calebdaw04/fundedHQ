import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { loadRuleTemplates } from "@/lib/data/workspace.server";
import { RuleEditor } from "@/components/admin/rule-editor";

export const metadata: Metadata = { title: "Rule editor" };

/** Admins only. Everyone else gets "not found", so the page's existence isn't advertised. */
export default async function Page() {
  if (!isSupabaseConfigured()) redirect("/login");
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect("/login?next=/app/admin/rules");
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", data.user.id).maybeSingle();
  if ((profile as { role?: string } | null)?.role !== "admin") notFound();

  const [templates, firms] = await Promise.all([
    loadRuleTemplates(supabase, { publishedOnly: false }),
    supabase.from("prop_firms").select("id, name").order("name"),
  ]);
  return <RuleEditor templates={templates} firms={(firms.data ?? []) as { id: string; name: string }[]} />;
}
