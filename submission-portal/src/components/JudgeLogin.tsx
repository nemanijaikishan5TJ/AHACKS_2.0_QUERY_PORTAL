"use client";

import { useState, type FormEvent } from "react";
import type { Session } from "@supabase/supabase-js";
import { getSupabaseClient } from "@/lib/supabase";

interface JudgeLoginProps {
  onLoginSuccess?: (session: Session) => void;
}

const SIGN_IN_TIMEOUT_MS = 20000;

export function JudgeLogin({ onLoginSuccess }: JudgeLoginProps) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (loading) return;
    setError(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setError("Please enter both your judge email and password.");
      return;
    }

    setLoading(true);
    let timeoutId: ReturnType<typeof setTimeout> | undefined;

    try {
      const supabase = getSupabaseClient();
      const timeoutPromise = new Promise<never>((_, reject) => {
        timeoutId = setTimeout(() => {
          reject(
            new Error(
              "Sign-in timed out. Please check your internet connection and try again."
            )
          );
        }, SIGN_IN_TIMEOUT_MS);
      });

      const { data, error: signInError } = await Promise.race([
        supabase.auth.signInWithPassword({
          email: trimmedEmail,
          password,
        }),
        timeoutPromise,
      ]);

      if (signInError) {
        setError(signInError.message || "Invalid email or password.");
        return;
      }

      if (data.session) {
        onLoginSuccess?.(data.session);
      } else {
        setError("Sign-in succeeded, but no active session was returned.");
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to sign in right now."
      );
    } finally {
      if (timeoutId) clearTimeout(timeoutId);
      setLoading(false);
    }
  };

  return (
    <section className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-14 sm:px-6">
      <div className="rounded-xl border border-[#262626] bg-[#141414] p-6 sm:p-8">
        <div className="mb-6 flex flex-col items-start gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-lg border border-[#facc15] bg-[#facc15] text-[#0a0a0a]">
            <span
              className="material-symbols-outlined select-none text-[26px]"
              aria-hidden="true"
            >
              gavel
            </span>
          </div>
          <div>
            <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-[#facc15]">
              ATC Club Organizers
            </p>
            <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-white">
              Judge Sign In
            </h1>
            <p className="mt-1 text-sm font-light text-[#a3a3a3]">
              Authenticate with your organizer or judge account to review and
              score AHACKS 2.0 submissions.
            </p>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="mb-5 flex items-start gap-2.5 rounded-lg border border-[#facc15] bg-[#0a0a0a] px-3.5 py-2.5 text-xs text-white"
          >
            <span
              className="material-symbols-outlined mt-0.5 shrink-0 select-none text-[16px] text-[#facc15]"
              aria-hidden="true"
            >
              error
            </span>
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="judge-email"
              className="flex items-center gap-1.5 font-mono text-[11px] font-medium uppercase tracking-wider text-[#a3a3a3]"
            >
              <span
                className="material-symbols-outlined select-none text-[15px] text-[#facc15]"
                aria-hidden="true"
              >
                mail
              </span>
              Email
            </label>
            <input
              id="judge-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (error) setError(null);
              }}
              placeholder="judge@atc.club"
              className="h-11 w-full rounded-lg border border-[#262626] bg-[#0a0a0a] px-3.5 text-sm font-normal text-white placeholder-[#a3a3a3]/60 transition-colors focus:border-[#facc15] focus:outline-none focus:ring-2 focus:ring-[#facc15]/30"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="judge-password"
              className="flex items-center gap-1.5 font-mono text-[11px] font-medium uppercase tracking-wider text-[#a3a3a3]"
            >
              <span
                className="material-symbols-outlined select-none text-[15px] text-[#facc15]"
                aria-hidden="true"
              >
                lock
              </span>
              Password
            </label>
            <div className="relative">
              <input
                id="judge-password"
                type={showPassword ? "text" : "password"}
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="Enter your password"
                className="h-11 w-full rounded-lg border border-[#262626] bg-[#0a0a0a] pl-3.5 pr-10 text-sm font-normal text-white placeholder-[#a3a3a3]/60 transition-colors focus:border-[#facc15] focus:outline-none focus:ring-2 focus:ring-[#facc15]/30"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-[#a3a3a3] transition-colors hover:text-[#facc15]"
              >
                <span
                  className="material-symbols-outlined select-none text-[18px]"
                  aria-hidden="true"
                >
                  {showPassword ? "visibility_off" : "visibility"}
                </span>
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="mt-2 flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#facc15] text-sm font-bold tracking-tight text-[#0a0a0a] transition-colors hover:bg-[#eab308] focus:outline-none focus:ring-2 focus:ring-[#facc15] focus:ring-offset-2 focus:ring-offset-[#141414] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {loading ? (
              <>
                <span
                  className="material-symbols-outlined animate-spin select-none text-[18px]"
                  aria-hidden="true"
                >
                  progress_activity
                </span>
                Signing in…
              </>
            ) : (
              "Sign In to Judge Desk"
            )}
          </button>
        </form>

        <p className="mt-5 border-t border-[#262626] pt-4 text-xs font-light italic leading-relaxed text-[#a3a3a3]">
          Judge and organizer accounts are provisioned in Supabase Auth by ATC
          Club.
        </p>
      </div>
    </section>
  );
}
