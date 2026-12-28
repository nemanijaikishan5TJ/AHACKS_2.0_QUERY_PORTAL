import Link from "next/link";
import { BrandHeader } from "@/components/BrandHeader";
import { TICKET_CATEGORIES } from "@/lib/types";

export default function HomePage() {
  return (
    <div className="flex min-h-screen flex-col bg-[#0a0a0a]">
      <BrandHeader />

      <main className="atc-grid-bg flex flex-1 flex-col">
        <section className="mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center px-4 py-16 sm:px-6 sm:py-24">
          <div className="max-w-3xl space-y-6">
            <div className="inline-flex items-center gap-2 rounded-sm border border-[#262626] bg-[#141414] px-3 py-1 font-mono text-xs uppercase tracking-[0.18em] text-[#facc15]">
              <span className="h-2 w-2 animate-pulse rounded-full bg-[#facc15]" />
              ATC Club · Official Hackathon Helpdesk
            </div>

            <h1 className="font-display text-4xl font-bold leading-[1.08] tracking-tight text-white sm:text-6xl">
              Need help during{" "}
              <span className="text-[#facc15]">AHACKS 2.0</span>? Talk to ATC
              live.
            </h1>

            <p className="max-w-2xl text-base font-light leading-relaxed text-[#a3a3a3] sm:text-lg">
              Submit a query in seconds—no account required. Chat directly with
              ATC Club volunteers in real time for registration, problem
              statements, payments, venue guidance, and everything else.
            </p>

            <div className="flex flex-col gap-3 pt-2 sm:flex-row sm:items-center">
              <Link
                href="/query"
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#facc15] px-6 py-3.5 text-sm font-bold tracking-tight text-[#0a0a0a] transition-colors hover:bg-[#eab308] focus:outline-none focus:ring-2 focus:ring-[#facc15] focus:ring-offset-2 focus:ring-offset-[#0a0a0a]"
              >
                <span
                  className="material-symbols-outlined select-none text-[18px]"
                  aria-hidden="true"
                >
                  chat
                </span>
                Open Student Query Portal
                <span
                  className="material-symbols-outlined select-none text-[18px]"
                  aria-hidden="true"
                >
                  arrow_forward
                </span>
              </Link>

              <Link
                href="/volunteer"
                className="inline-flex items-center justify-center gap-2 rounded-lg border border-[#262626] bg-[#141414] px-6 py-3.5 text-sm font-semibold text-white transition-colors hover:border-[#facc15] hover:text-[#facc15] focus:outline-none focus:ring-2 focus:ring-[#facc15] focus:ring-offset-2 focus:ring-offset-[#0a0a0a]"
              >
                <span
                  className="material-symbols-outlined select-none text-[18px]"
                  aria-hidden="true"
                >
                  support_agent
                </span>
                Volunteer Dashboard
              </Link>
            </div>
          </div>

          <div className="mt-14 grid gap-4 sm:grid-cols-3">
            <div className="rounded-lg border border-[#262626] bg-[#141414] p-5">
              <div className="mb-3 inline-flex h-9 w-9 items-center justify-center rounded-md border border-[#262626] bg-[#0a0a0a] text-[#facc15]">
                <span
                  className="material-symbols-outlined select-none text-[18px]"
                  aria-hidden="true"
                >
                  bolt
                </span>
              </div>
              <h2 className="font-display text-base font-bold tracking-tight text-white">
                Instant, No Sign-Up
              </h2>
              <p className="mt-1.5 text-sm font-light leading-relaxed text-[#a3a3a3]">
                Students drop in, pick a category, and land straight in a live
                chat thread. Refresh anytime without losing your ticket.
              </p>
            </div>

            <div className="rounded-lg border border-[#262626] bg-[#141414] p-5">
              <div className="mb-3 inline-flex h-9 w-9 items-center justify-center rounded-md border border-[#262626] bg-[#0a0a0a] text-[#facc15]">
                <span
                  className="material-symbols-outlined select-none text-[18px]"
                  aria-hidden="true"
                >
                  schedule
                </span>
              </div>
              <h2 className="font-display text-base font-bold tracking-tight text-white">
                Real-Time Resolution
              </h2>
              <p className="mt-1.5 text-sm font-light leading-relaxed text-[#a3a3a3]">
                Powered by Supabase Realtime so messages and status changes
                between Open, In Progress, and Resolved sync immediately.
              </p>
            </div>

            <div className="rounded-lg border border-[#262626] bg-[#141414] p-5">
              <div className="mb-3 inline-flex h-9 w-9 items-center justify-center rounded-md border border-[#262626] bg-[#0a0a0a] text-[#facc15]">
                <span
                  className="material-symbols-outlined select-none text-[18px]"
                  aria-hidden="true"
                >
                  label
                </span>
              </div>
              <h2 className="font-display text-base font-bold tracking-tight text-white">
                Supported Categories
              </h2>
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {TICKET_CATEGORIES.map((category) => (
                  <span
                    key={category}
                    className="rounded-sm border border-[#262626] bg-[#0a0a0a] px-2 py-0.5 font-mono text-[11px] font-medium text-[#a3a3a3]"
                  >
                    {category}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-[#262626] bg-[#0a0a0a]">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-2 px-4 py-5 text-xs text-[#a3a3a3] sm:flex-row sm:px-6">
          <span>
            <strong className="font-semibold text-white">AHACKS 2.0</strong>{" "}
            Query Portal
          </span>
          <span className="font-mono uppercase tracking-[0.14em]">
            Built by <span className="text-[#facc15]">ATC Club</span>
          </span>
        </div>
      </footer>
    </div>
  );
}
