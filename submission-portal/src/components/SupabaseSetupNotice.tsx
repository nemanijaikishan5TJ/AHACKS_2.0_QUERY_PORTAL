interface SupabaseSetupNoticeProps {
  context: "student" | "volunteer";
}

export function SupabaseSetupNotice({ context }: SupabaseSetupNoticeProps) {
  return (
    <div className="mx-auto my-10 max-w-2xl rounded-lg border border-[#facc15]/60 bg-[#141414] p-6 sm:p-8">
      <div className="flex items-start gap-4">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-[#facc15] text-[#0a0a0a]">
          <span
            className="material-symbols-outlined select-none text-[22px]"
            aria-hidden="true"
          >
            terminal
          </span>
        </div>
        <div className="min-w-0 flex-1 space-y-3">
          <p className="font-mono text-xs font-semibold uppercase tracking-[0.16em] text-[#facc15]">
            Configuration Required
          </p>
          <h2 className="font-display text-xl font-bold tracking-tight text-white">
            Connect Supabase to activate{" "}
            {context === "student" ? "live student chat" : "the volunteer dashboard"}
          </h2>
          <p className="text-sm font-light italic leading-relaxed text-[#a3a3a3]">
            This portal requires your Supabase project URL and anon key. Copy{" "}
            <code className="rounded bg-[#0a0a0a] px-1.5 py-0.5 font-mono text-xs text-white">
              .env.local.example
            </code>{" "}
            to{" "}
            <code className="rounded bg-[#0a0a0a] px-1.5 py-0.5 font-mono text-xs text-white">
              .env.local
            </code>
            , add your credentials, and execute{" "}
            <code className="rounded bg-[#0a0a0a] px-1.5 py-0.5 font-mono text-xs text-white">
              supabase/submissions_schema.sql
            </code>{" "}
            in the Supabase SQL Editor.
          </p>
          <pre className="overflow-x-auto rounded-md border border-[#262626] bg-[#0a0a0a] p-4 font-mono text-xs text-white">
{`NEXT_PUBLIC_SUPABASE_URL=https://your-project-ref.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-supabase-anon-key`}
          </pre>
        </div>
      </div>
    </div>
  );
}
