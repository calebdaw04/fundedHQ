import "server-only";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import type { ActionResult } from "@/lib/validation/result";

export type Supabase = Awaited<ReturnType<typeof createClient>>;

export const SIGNED_OUT: ActionResult = { ok: false, error: "Your session has ended. Sign in again." };

/** The signed-in user and a client scoped to them, or null. */
export async function session() {
  if (!isSupabaseConfigured()) return null;
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  return data.user ? { supabase, user: data.user } : null;
}

export function invalid(message = "Some of the details aren’t valid. Check the form and try again."): ActionResult {
  return { ok: false, error: message };
}

/** Refresh every workspace screen after a change. */
export function revalidateWorkspace() {
  revalidatePath("/app", "layout");
}
