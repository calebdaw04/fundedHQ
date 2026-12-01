"use client";

import { createBrowserClient } from "@supabase/ssr";
import { supabaseAnonKey, supabaseUrl } from "./env";

/** Supabase client for the browser (used for OAuth redirects). */
export function createClient() {
  return createBrowserClient(supabaseUrl, supabaseAnonKey);
}
