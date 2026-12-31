import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";

export const isSupabaseConfigured: boolean =
  Boolean(supabaseUrl) &&
  Boolean(supabaseAnonKey) &&
  !supabaseUrl.includes("your-project-ref") &&
  !supabaseAnonKey.includes("your-supabase-anon-key");

let clientInstance: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient {
  if (!isSupabaseConfigured) {
    throw new Error(
      "Supabase environment variables are missing. Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY to .env.local."
    );
  }

  if (!clientInstance) {
    clientInstance = createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
      realtime: {
        params: {
          eventsPerSecond: 10,
        },
      },
    });
  }

  return clientInstance;
}

export interface SupabaseErrorLike {
  code?: string;
  message?: string;
  details?: string | null;
  hint?: string | null;
}

export function logAndExtractSupabaseError(
  scope: string,
  context: string,
  err: unknown,
  fallback: string
): {
  message: string;
  code?: string;
  details?: string | null;
  hint?: string | null;
  formatted: string;
} {
  if (err && typeof err === "object") {
    const e = err as SupabaseErrorLike;
    const summary = {
      code: e.code ?? null,
      message: e.message ?? null,
      details: e.details ?? null,
      hint: e.hint ?? null,
    };
    console.error(`[${scope}] ${context}: ${JSON.stringify(summary)}`, summary);
    const baseMessage =
      typeof e.message === "string" && e.message.trim().length > 0
        ? e.message.trim()
        : fallback;
    const extras: string[] = [];
    if (e.code) extras.push(`code: ${e.code}`);
    if (e.details) extras.push(`details: ${e.details}`);
    if (e.hint) extras.push(`hint: ${e.hint}`);
    return {
      message: baseMessage,
      code: e.code,
      details: e.details ?? null,
      hint: e.hint ?? null,
      formatted:
        extras.length > 0 ? `${baseMessage} (${extras.join(" · ")})` : baseMessage,
    };
  }
  console.error(`[${scope}] ${context}:`, err);
  return { message: fallback, formatted: fallback };
}
