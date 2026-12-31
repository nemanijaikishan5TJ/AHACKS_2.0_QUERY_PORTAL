"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { BrandHeader } from "@/components/BrandHeader";
import { JudgeLogin } from "@/components/JudgeLogin";
import { SubmissionStatusBadge } from "@/components/SubmissionStatusBadge";
import { SupabaseSetupNotice } from "@/components/SupabaseSetupNotice";
import { formatRelativeTime, formatShortId } from "@/lib/format";
import {
  getSupabaseClient,
  isSupabaseConfigured,
  logAndExtractSupabaseError,
} from "@/lib/supabase";
import {
  SUBMISSION_TRACKS,
  type Submission,
  type SubmissionStatus,
  type SubmissionTrack,
} from "@/lib/types";

type TrackFilter = "all" | SubmissionTrack;
type StatusFilter = "all" | SubmissionStatus;

function sortNewestFirst(list: Submission[]): Submission[] {
  return [...list].sort(
    (a, b) =>
      new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  );
}

function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString([], {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export function JudgeDashboard() {
  const [authLoading, setAuthLoading] = useState(isSupabaseConfigured);
  const [session, setSession] = useState<Session | null>(null);
  const [signingOut, setSigningOut] = useState(false);
  const authEventReceivedRef = useRef(false);

  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [realtimeLive, setRealtimeLive] = useState(false);

  const [searchQuery, setSearchQuery] = useState("");
  const [trackFilter, setTrackFilter] = useState<TrackFilter>("all");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [scoreDraft, setScoreDraft] = useState("");
  const [notesDraft, setNotesDraft] = useState("");
  const [drawerError, setDrawerError] = useState<string | null>(null);
  const [drawerSavedMessage, setDrawerSavedMessage] = useState<string | null>(
    null
  );
  const [savingEvaluation, setSavingEvaluation] = useState(false);
  const [updatingStatus, setUpdatingStatus] =
    useState<SubmissionStatus | null>(null);
  const [copiedId, setCopiedId] = useState(false);

  // Auth bootstrap & listener (prevents stale getSession races)
  useEffect(() => {
    if (!isSupabaseConfigured) {
      setAuthLoading(false);
      return;
    }

    let mounted = true;
    const supabase = getSupabaseClient();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!mounted) return;
      authEventReceivedRef.current = true;
      setSession((current) =>
        current?.access_token === nextSession?.access_token
          ? current
          : nextSession
      );
      setAuthLoading(false);
    });

    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (!mounted || authEventReceivedRef.current) return;
        setSession(data.session);
      })
      .catch(() => {
        // Keep current session state on transient bootstrap failures
      })
      .finally(() => {
        if (mounted) setAuthLoading(false);
      });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  const handleLoginSuccess = useCallback((nextSession: Session) => {
    setSession(nextSession);
    setAuthLoading(false);
    setError(null);
  }, []);

  const fetchSubmissions = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const supabase = getSupabaseClient();
      const { data, error: fetchError } = await supabase
        .from("submissions")
        .select("*")
        .order("created_at", { ascending: false });

      if (fetchError) throw fetchError;
      setSubmissions((data ?? []) as Submission[]);
    } catch (err) {
      const { formatted, code } = logAndExtractSupabaseError(
        "JudgeDashboard",
        "fetchSubmissions failed",
        err,
        "Failed to load submissions."
      );
      if (code === "42501") {
        setError(
          `${formatted} — Verify authenticated SELECT grants and RLS policy in supabase/submissions_schema.sql.`
        );
      } else {
        setError(formatted);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  // Load submissions & subscribe to live updates once signed in (keyed by user ID
  // so background JWT token refreshes don't flash the loading state or drop the channel)
  const sessionUserId = session?.user?.id ?? null;

  useEffect(() => {
    if (!isSupabaseConfigured || !sessionUserId) {
      setSubmissions([]);
      setSelectedId(null);
      return;
    }

    void fetchSubmissions();

    const supabase = getSupabaseClient();
    const channel = supabase
      .channel("judge-submissions-live")
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "submissions",
        },
        (payload) => {
          const inserted = payload.new as Submission;
          setSubmissions((prev) => {
            if (prev.some((s) => s.id === inserted.id)) return prev;
            return sortNewestFirst([inserted, ...prev]);
          });
        }
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "submissions",
        },
        (payload) => {
          const updated = payload.new as Submission;
          setSubmissions((prev) =>
            sortNewestFirst(
              prev.map((s) => (s.id === updated.id ? updated : s))
            )
          );
        }
      )
      .on(
        "postgres_changes",
        {
          event: "DELETE",
          schema: "public",
          table: "submissions",
        },
        (payload) => {
          const deletedId = (payload.old as { id?: string }).id;
          if (!deletedId) return;
          setSubmissions((prev) => prev.filter((s) => s.id !== deletedId));
          setSelectedId((current) => (current === deletedId ? null : current));
        }
      )
      .subscribe((status) => {
        setRealtimeLive(status === "SUBSCRIBED");
      });

    return () => {
      void supabase.removeChannel(channel);
      setRealtimeLive(false);
    };
  }, [sessionUserId, fetchSubmissions]);

  const selectedSubmission = useMemo(
    () => submissions.find((s) => s.id === selectedId) ?? null,
    [submissions, selectedId]
  );

  // Sync draft score/notes whenever a different submission is opened
  useEffect(() => {
    if (!selectedSubmission) return;
    setScoreDraft(
      selectedSubmission.score !== null ? String(selectedSubmission.score) : ""
    );
    setNotesDraft(selectedSubmission.judge_notes ?? "");
    setDrawerError(null);
    setDrawerSavedMessage(null);
    setCopiedId(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedSubmission?.id]);

  // Close drawer with Escape key
  useEffect(() => {
    if (!selectedId) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSelectedId(null);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [selectedId]);

  const stats = useMemo(
    () => ({
      total: submissions.length,
      underReview: submissions.filter((s) => s.status === "under-review")
        .length,
      shortlisted: submissions.filter((s) => s.status === "shortlisted").length,
      submitted: submissions.filter((s) => s.status === "submitted").length,
    }),
    [submissions]
  );

  const filteredSubmissions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return submissions.filter((s) => {
      if (trackFilter !== "all" && s.track !== trackFilter) return false;
      if (statusFilter !== "all" && s.status !== statusFilter) return false;
      if (!q) return true;
      return (
        s.team_name.toLowerCase().includes(q) ||
        s.project_title.toLowerCase().includes(q)
      );
    });
  }, [submissions, searchQuery, trackFilter, statusFilter]);

  const ensureActiveSession = async () => {
    const supabase = getSupabaseClient();
    const { data, error: sessionError } = await supabase.auth.getSession();
    if (sessionError) throw sessionError;
    if (!data.session) {
      setSession(null);
      setSelectedId(null);
      setError("Your judge session expired. Please sign in again.");
      return null;
    }
    return supabase;
  };

  const handleUpdateStatus = async (nextStatus: SubmissionStatus) => {
    if (!selectedSubmission || updatingStatus !== null) return;
    setUpdatingStatus(nextStatus);
    setDrawerError(null);
    setDrawerSavedMessage(null);

    try {
      const supabase = await ensureActiveSession();
      if (!supabase) return;

      const { data, error: updateError } = await supabase
        .from("submissions")
        .update({
          status: nextStatus,
          updated_at: new Date().toISOString(),
        })
        .eq("id", selectedSubmission.id)
        .select("*")
        .maybeSingle();

      if (updateError) throw updateError;
      if (!data) {
        const msg =
          "No submission row was updated. Check RLS UPDATE policy on public.submissions for authenticated users.";
        setDrawerError(msg);
        return;
      }

      const updated = data as Submission;
      setSubmissions((prev) =>
        sortNewestFirst(prev.map((s) => (s.id === updated.id ? updated : s)))
      );
      setDrawerSavedMessage(`Status updated to "${updated.status}".`);
    } catch (err) {
      const { formatted, code } = logAndExtractSupabaseError(
        "JudgeDashboard",
        `submissions.update status (${nextStatus}) failed`,
        err,
        "Could not update submission status."
      );
      if (code === "42501") {
        setDrawerError(
          `${formatted} — Verify GRANT UPDATE and RLS UPDATE policy on public.submissions.`
        );
      } else {
        setDrawerError(formatted);
      }
    } finally {
      setUpdatingStatus(null);
    }
  };

  const handleSaveEvaluation = async () => {
    if (!selectedSubmission || savingEvaluation) return;
    setDrawerError(null);
    setDrawerSavedMessage(null);

    const trimmedScore = scoreDraft.trim();
    let parsedScore: number | null = null;
    if (trimmedScore.length > 0) {
      const num = Number(trimmedScore);
      if (!Number.isInteger(num) || num < 0 || num > 100) {
        setDrawerError("Score must be a whole number between 0 and 100.");
        return;
      }
      parsedScore = num;
    }

    setSavingEvaluation(true);
    try {
      const supabase = await ensureActiveSession();
      if (!supabase) return;

      const { data, error: updateError } = await supabase
        .from("submissions")
        .update({
          score: parsedScore,
          judge_notes: notesDraft.trim() || null,
          updated_at: new Date().toISOString(),
        })
        .eq("id", selectedSubmission.id)
        .select("*")
        .maybeSingle();

      if (updateError) throw updateError;
      if (!data) {
        setDrawerError(
          "No submission row was updated. Check RLS UPDATE policy on public.submissions."
        );
        return;
      }

      const updated = data as Submission;
      setSubmissions((prev) =>
        sortNewestFirst(prev.map((s) => (s.id === updated.id ? updated : s)))
      );
      setScoreDraft(updated.score !== null ? String(updated.score) : "");
      setNotesDraft(updated.judge_notes ?? "");
      setDrawerSavedMessage("Score and judge notes saved.");
    } catch (err) {
      const { formatted, code } = logAndExtractSupabaseError(
        "JudgeDashboard",
        "submissions.update evaluation failed",
        err,
        "Could not save evaluation."
      );
      if (code === "42501") {
        setDrawerError(
          `${formatted} — Verify GRANT UPDATE and RLS UPDATE policy on public.submissions.`
        );
      } else {
        setDrawerError(formatted);
      }
    } finally {
      setSavingEvaluation(false);
    }
  };

  const handleCopyId = async () => {
    if (!selectedSubmission) return;
    try {
      await navigator.clipboard.writeText(selectedSubmission.id);
      setCopiedId(true);
      setTimeout(() => setCopiedId(false), 1800);
    } catch {
      // Clipboard may be unavailable
    }
  };

  const handleSignOut = async () => {
    if (signingOut) return;
    setSigningOut(true);
    try {
      const supabase = getSupabaseClient();
      const { error: signOutError } = await supabase.auth.signOut();
      if (signOutError) {
        logAndExtractSupabaseError(
          "JudgeDashboard",
          "auth.signOut warning",
          signOutError,
          "Sign-out returned a warning."
        );
      }
    } catch (err) {
      logAndExtractSupabaseError(
        "JudgeDashboard",
        "auth.signOut failed",
        err,
        "Failed to reach Supabase during sign-out; cleared local session."
      );
    } finally {
      setSession(null);
      setSubmissions([]);
      setSelectedId(null);
      setError(null);
      setSigningOut(false);
    }
  };

  const headerRightSlot = session ? (
    <div className="flex items-center gap-2">
      <span className="hidden items-center gap-1.5 rounded-sm border border-[#262626] bg-[#141414] px-2.5 py-1 font-mono text-[10px] font-light uppercase tracking-wider text-[#a3a3a3] md:inline-flex">
        <span
          className={`h-2 w-2 rounded-full ${
            realtimeLive ? "animate-pulse bg-[#facc15]" : "bg-[#525252]"
          }`}
        />
        {realtimeLive ? "Live" : "Syncing"}
      </span>
      <button
        type="button"
        onClick={() => void handleSignOut()}
        disabled={signingOut}
        className="inline-flex items-center gap-1.5 rounded-md border border-[#262626] bg-[#141414] px-3 py-1.5 text-xs font-medium text-white transition-colors hover:border-[#facc15] hover:text-[#facc15] disabled:opacity-50"
      >
        <span
          className={`material-symbols-outlined select-none text-[16px] ${
            signingOut ? "animate-spin" : ""
          }`}
          aria-hidden="true"
        >
          {signingOut ? "progress_activity" : "logout"}
        </span>
        <span>{signingOut ? "Signing out…" : "Sign Out"}</span>
      </button>
    </div>
  ) : undefined;

  return (
    <div className="flex min-h-screen flex-col bg-[#0a0a0a]">
      <BrandHeader mode="submissions" rightSlot={headerRightSlot} />

      <main className="flex flex-1 flex-col">
        {!isSupabaseConfigured ? (
          <div className="px-4">
            <SupabaseSetupNotice context="volunteer" />
          </div>
        ) : authLoading ? (
          <div className="flex flex-1 items-center justify-center p-12 text-[#a3a3a3]">
            <span
              className="material-symbols-outlined mr-2.5 animate-spin select-none text-[20px] text-[#facc15]"
              aria-hidden="true"
            >
              progress_activity
            </span>
            <span className="text-sm font-light italic text-[#a3a3a3]">
              Verifying judge session…
            </span>
          </div>
        ) : !session ? (
          <JudgeLogin onLoginSuccess={handleLoginSuccess} />
        ) : (
          <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 px-4 py-8 sm:px-6">
            {/* Heading */}
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-[#facc15]">
                  Organizer Evaluation Desk
                </p>
                <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
                  Project Submissions
                </h1>
                <p className="mt-1 text-xs font-light text-[#a3a3a3]">
                  Signed in as{" "}
                  <span className="font-medium text-white">
                    {session.user.email}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => void fetchSubmissions()}
                disabled={loading}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#262626] bg-[#141414] px-3 py-2 text-xs font-medium text-white transition-colors hover:border-[#facc15] hover:text-[#facc15] disabled:opacity-50"
              >
                <span
                  className={`material-symbols-outlined select-none text-[16px] ${
                    loading ? "animate-spin text-[#facc15]" : ""
                  }`}
                  aria-hidden="true"
                >
                  {loading ? "progress_activity" : "refresh"}
                </span>
                Refresh
              </button>
            </div>

            {error && (
              <div
                role="alert"
                className="flex items-start justify-between gap-3 rounded-lg border border-[#facc15] bg-[#141414] px-4 py-3 text-xs text-white"
              >
                <div className="flex items-start gap-2">
                  <span
                    className="material-symbols-outlined mt-0.5 shrink-0 select-none text-[18px] text-[#facc15]"
                    aria-hidden="true"
                  >
                    error
                  </span>
                  <span className="leading-relaxed">{error}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setError(null)}
                  className="shrink-0 font-mono text-[10px] uppercase tracking-wider text-[#a3a3a3] hover:text-[#facc15]"
                >
                  Dismiss
                </button>
              </div>
            )}

            {/* Stats Cards */}
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="rounded-xl border border-[#262626] bg-[#141414] p-5">
                <div className="flex items-center justify-between">
                  <p className="font-mono text-[11px] font-medium uppercase tracking-wider text-[#a3a3a3]">
                    Total Submissions
                  </p>
                  <span
                    className="material-symbols-outlined select-none text-[20px] text-[#a3a3a3]"
                    aria-hidden="true"
                  >
                    inventory_2
                  </span>
                </div>
                <p className="mt-2 font-display text-3xl font-bold tracking-tight text-white">
                  {stats.total}
                </p>
                <p className="mt-1 text-xs font-light text-[#a3a3a3]">
                  {stats.submitted} awaiting review
                </p>
              </div>

              <div className="rounded-xl border border-[#262626] bg-[#141414] p-5">
                <div className="flex items-center justify-between">
                  <p className="font-mono text-[11px] font-medium uppercase tracking-wider text-[#a3a3a3]">
                    Under Review
                  </p>
                  <span
                    className="material-symbols-outlined select-none text-[20px] text-white"
                    aria-hidden="true"
                  >
                    rate_review
                  </span>
                </div>
                <p className="mt-2 font-display text-3xl font-bold tracking-tight text-white">
                  {stats.underReview}
                </p>
                <p className="mt-1 text-xs font-light text-[#a3a3a3]">
                  Currently being evaluated
                </p>
              </div>

              <div className="rounded-xl border border-[#facc15]/60 bg-[#141414] p-5">
                <div className="flex items-center justify-between">
                  <p className="font-mono text-[11px] font-medium uppercase tracking-wider text-[#facc15]">
                    Shortlisted
                  </p>
                  <span
                    className="material-symbols-outlined select-none text-[20px] text-[#facc15]"
                    aria-hidden="true"
                  >
                    star
                  </span>
                </div>
                <p className="mt-2 font-display text-3xl font-bold tracking-tight text-[#facc15]">
                  {stats.shortlisted}
                </p>
                <p className="mt-1 text-xs font-light text-[#a3a3a3]">
                  Selected for final demo
                </p>
              </div>
            </div>

            {/* Search + Filters */}
            <div className="space-y-4 rounded-xl border border-[#262626] bg-[#141414] p-4 sm:p-5">
              <div className="relative">
                <span
                  className="material-symbols-outlined pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 select-none text-[18px] text-[#a3a3a3]"
                  aria-hidden="true"
                >
                  search
                </span>
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search by team name or project title…"
                  aria-label="Search submissions"
                  className="h-10 w-full rounded-lg border border-[#262626] bg-[#0a0a0a] pl-10 pr-3.5 text-sm font-normal text-white placeholder-[#a3a3a3]/60 transition-colors focus:border-[#facc15] focus:outline-none focus:ring-2 focus:ring-[#facc15]/30"
                />
              </div>

              <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                {/* Track Filter Pills */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="mr-1 inline-flex items-center gap-1 font-mono text-[10px] font-light uppercase tracking-wider text-[#a3a3a3]">
                    <span
                      className="material-symbols-outlined select-none text-[15px]"
                      aria-hidden="true"
                    >
                      category
                    </span>
                    Track:
                  </span>
                  {(["all", ...SUBMISSION_TRACKS] as const).map((item) => {
                    const active = trackFilter === item;
                    return (
                      <button
                        key={item}
                        type="button"
                        onClick={() => setTrackFilter(item)}
                        className={`rounded-sm border px-2.5 py-1 font-mono text-[11px] font-medium transition-colors ${
                          active
                            ? "border-[#facc15] bg-[#facc15] text-[#0a0a0a]"
                            : "border-[#262626] bg-[#0a0a0a] text-[#a3a3a3] hover:border-[#facc15]/60 hover:text-white"
                        }`}
                      >
                        {item === "all" ? "All" : item}
                      </button>
                    );
                  })}
                </div>

                {/* Status Filter Pills */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="mr-1 inline-flex items-center gap-1 font-mono text-[10px] font-light uppercase tracking-wider text-[#a3a3a3]">
                    <span
                      className="material-symbols-outlined select-none text-[15px]"
                      aria-hidden="true"
                    >
                      filter_list
                    </span>
                    Status:
                  </span>
                  {(
                    [
                      { key: "all", label: "All" },
                      { key: "submitted", label: "Submitted" },
                      { key: "under-review", label: "Under Review" },
                      { key: "shortlisted", label: "Shortlisted" },
                    ] as const
                  ).map((tab) => {
                    const active = statusFilter === tab.key;
                    return (
                      <button
                        key={tab.key}
                        type="button"
                        onClick={() => setStatusFilter(tab.key)}
                        className={`rounded-sm border px-2.5 py-1 font-mono text-[11px] font-medium transition-colors ${
                          active
                            ? "border-[#facc15] bg-[#facc15] text-[#0a0a0a]"
                            : "border-[#262626] bg-[#0a0a0a] text-[#a3a3a3] hover:border-[#facc15]/60 hover:text-white"
                        }`}
                      >
                        {tab.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Submissions Table / List */}
            <div className="overflow-hidden rounded-xl border border-[#262626] bg-[#141414]">
              {loading ? (
                <div className="flex items-center justify-center p-16 text-[#a3a3a3]">
                  <span
                    className="material-symbols-outlined mr-2 animate-spin select-none text-[20px] text-[#facc15]"
                    aria-hidden="true"
                  >
                    progress_activity
                  </span>
                  <span className="text-sm font-light italic text-[#a3a3a3]">
                    Loading submissions…
                  </span>
                </div>
              ) : filteredSubmissions.length === 0 ? (
                <div className="flex flex-col items-center justify-center gap-2 px-6 py-16 text-center">
                  <span
                    className="material-symbols-outlined select-none text-[36px] text-[#a3a3a3]/40"
                    aria-hidden="true"
                  >
                    inbox
                  </span>
                  <p className="text-sm font-medium italic text-white">
                    No submissions found
                  </p>
                  <p className="text-xs font-light italic text-[#a3a3a3]">
                    {submissions.length === 0
                      ? "New team projects submitted on /submit will appear here live."
                      : "Try clearing your search query or filters."}
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[720px] border-collapse text-left">
                    <thead>
                      <tr className="border-b border-[#262626] bg-[#0a0a0a] font-mono text-[10px] font-medium uppercase tracking-wider text-[#a3a3a3]">
                        <th className="px-5 py-3.5">Project</th>
                        <th className="px-4 py-3.5">Team</th>
                        <th className="px-4 py-3.5">Track</th>
                        <th className="px-4 py-3.5">Status</th>
                        <th className="px-4 py-3.5 text-center">Score</th>
                        <th className="px-5 py-3.5 text-right">Submitted</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#262626]">
                      {filteredSubmissions.map((item) => {
                        const isActive = item.id === selectedId;
                        return (
                          <tr
                            key={item.id}
                            onClick={() => setSelectedId(item.id)}
                            role="button"
                            tabIndex={0}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault();
                                setSelectedId(item.id);
                              }
                            }}
                            className={`cursor-pointer transition-colors focus:outline-none focus-visible:bg-[#1f1f1f] ${
                              isActive
                                ? "bg-[#1f1f1f]"
                                : "hover:bg-[#1f1f1f]/60"
                            }`}
                          >
                            <td className="px-5 py-4">
                              <p className="font-display text-sm font-bold tracking-tight text-white">
                                {item.project_title}
                              </p>
                              <p className="mt-0.5 line-clamp-1 max-w-sm text-xs font-light text-[#a3a3a3]">
                                {item.tagline}
                              </p>
                            </td>
                            <td className="px-4 py-4">
                              <p className="text-sm font-medium text-white">
                                {item.team_name}
                              </p>
                              <p className="mt-0.5 font-mono text-[10px] font-light text-[#a3a3a3]">
                                #{formatShortId(item.id)}
                              </p>
                            </td>
                            <td className="px-4 py-4">
                              <span className="inline-flex rounded-sm border border-[#262626] bg-[#0a0a0a] px-2 py-0.5 font-mono text-[11px] font-medium text-[#a3a3a3]">
                                {item.track}
                              </span>
                            </td>
                            <td className="px-4 py-4">
                              <SubmissionStatusBadge
                                status={item.status}
                                compact
                              />
                            </td>
                            <td className="px-4 py-4 text-center">
                              {item.score !== null ? (
                                <span className="inline-flex rounded-sm border border-[#facc15]/60 bg-[#0a0a0a] px-2 py-0.5 font-mono text-xs font-bold text-[#facc15]">
                                  {item.score}
                                </span>
                              ) : (
                                <span className="font-mono text-xs font-light italic text-[#a3a3a3]">
                                  —
                                </span>
                              )}
                            </td>
                            <td className="px-5 py-4 text-right font-mono text-[11px] font-light text-[#a3a3a3]">
                              {formatRelativeTime(item.created_at)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}
      </main>

      {/* ================= SLIDE-OVER DETAIL DRAWER ================= */}
      {selectedSubmission && (
        <div
          className="fixed inset-0 z-50 flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-label={`Submission details for ${selectedSubmission.project_title}`}
        >
          {/* Backdrop */}
          <div
            className="fixed inset-0 bg-black/75 backdrop-blur-[2px]"
            onClick={() => setSelectedId(null)}
          />

          {/* Drawer Panel */}
          <div className="relative z-10 flex h-full w-full max-w-xl flex-col border-l border-[#262626] bg-[#141414] shadow-2xl">
            {/* Drawer Header */}
            <div className="flex items-start justify-between gap-4 border-b border-[#262626] bg-[#0a0a0a] px-5 py-4 sm:px-6">
              <div className="min-w-0 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <SubmissionStatusBadge status={selectedSubmission.status} />
                  <span className="rounded-sm border border-[#262626] bg-[#141414] px-2 py-0.5 font-mono text-[11px] font-medium text-[#a3a3a3]">
                    {selectedSubmission.track}
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyId}
                    title="Copy full submission ID"
                    className="inline-flex items-center gap-1 rounded-sm border border-[#262626] bg-[#141414] px-2 py-0.5 font-mono text-[11px] font-light text-[#a3a3a3] transition-colors hover:border-[#facc15] hover:text-white"
                  >
                    #{formatShortId(selectedSubmission.id)}
                    <span
                      className={`material-symbols-outlined select-none text-[13px] ${
                        copiedId ? "text-[#facc15]" : ""
                      }`}
                      aria-hidden="true"
                    >
                      {copiedId ? "check" : "content_copy"}
                    </span>
                  </button>
                </div>
                <h2 className="font-display text-xl font-bold tracking-tight text-white">
                  {selectedSubmission.project_title}
                </h2>
                <p className="text-xs font-light text-[#a3a3a3]">
                  {selectedSubmission.tagline}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedId(null)}
                aria-label="Close submission drawer"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-[#262626] bg-[#141414] text-[#a3a3a3] transition-colors hover:border-[#facc15] hover:text-[#facc15]"
              >
                <span
                  className="material-symbols-outlined select-none text-[20px]"
                  aria-hidden="true"
                >
                  close
                </span>
              </button>
            </div>

            {/* Drawer Body */}
            <div className="atc-scroll flex-1 space-y-6 overflow-y-auto px-5 py-5 sm:px-6">
              {drawerError && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-lg border border-[#facc15] bg-[#0a0a0a] px-3.5 py-2.5 text-xs text-white"
                >
                  <span
                    className="material-symbols-outlined mt-0.5 shrink-0 select-none text-[16px] text-[#facc15]"
                    aria-hidden="true"
                  >
                    error
                  </span>
                  <span className="leading-relaxed">{drawerError}</span>
                </div>
              )}

              {drawerSavedMessage && (
                <div className="flex items-center gap-2 rounded-lg border border-[#262626] bg-[#0a0a0a] px-3.5 py-2.5 text-xs italic text-[#facc15]">
                  <span
                    className="material-symbols-outlined shrink-0 select-none text-[16px]"
                    aria-hidden="true"
                  >
                    check_circle
                  </span>
                  <span>{drawerSavedMessage}</span>
                </div>
              )}

              {/* Team Metadata */}
              <div className="grid gap-3 rounded-lg border border-[#262626] bg-[#0a0a0a] p-4 sm:grid-cols-2">
                <div>
                  <p className="font-mono text-[10px] font-light uppercase tracking-wider text-[#a3a3a3]">
                    Team
                  </p>
                  <p className="mt-0.5 text-sm font-semibold text-white">
                    {selectedSubmission.team_name}
                  </p>
                </div>
                <div>
                  <p className="font-mono text-[10px] font-light uppercase tracking-wider text-[#a3a3a3]">
                    Leader
                  </p>
                  <p className="mt-0.5 text-sm font-medium text-white">
                    {selectedSubmission.team_leader_name}
                  </p>
                  <p className="truncate text-xs font-light text-[#a3a3a3]">
                    {selectedSubmission.team_leader_email}
                  </p>
                </div>
                <div>
                  <p className="font-mono text-[10px] font-light uppercase tracking-wider text-[#a3a3a3]">
                    Submitted
                  </p>
                  <p className="mt-0.5 text-xs font-light text-[#a3a3a3]">
                    {formatDateTime(selectedSubmission.created_at)}
                  </p>
                </div>
                <div>
                  <p className="font-mono text-[10px] font-light uppercase tracking-wider text-[#a3a3a3]">
                    Last Updated
                  </p>
                  <p className="mt-0.5 text-xs font-light text-[#a3a3a3]">
                    {formatDateTime(selectedSubmission.updated_at)}
                  </p>
                </div>
              </div>

              {/* Project Links */}
              <div className="space-y-2.5">
                <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#a3a3a3]">
                  Project Links
                </p>
                <div className="grid gap-2.5 sm:grid-cols-2">
                  <a
                    href={selectedSubmission.github_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-between gap-2 rounded-lg border border-[#262626] bg-[#0a0a0a] px-3.5 py-2.5 text-xs font-semibold text-white transition-colors hover:border-[#facc15] hover:text-[#facc15]"
                  >
                    <span className="inline-flex items-center gap-2">
                      <span
                        className="material-symbols-outlined select-none text-[16px] text-[#facc15]"
                        aria-hidden="true"
                      >
                        code
                      </span>
                      GitHub Repo
                    </span>
                    <span
                      className="material-symbols-outlined select-none text-[14px]"
                      aria-hidden="true"
                    >
                      open_in_new
                    </span>
                  </a>

                  <a
                    href={selectedSubmission.demo_video_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-between gap-2 rounded-lg border border-[#262626] bg-[#0a0a0a] px-3.5 py-2.5 text-xs font-semibold text-white transition-colors hover:border-[#facc15] hover:text-[#facc15]"
                  >
                    <span className="inline-flex items-center gap-2">
                      <span
                        className="material-symbols-outlined select-none text-[16px] text-[#facc15]"
                        aria-hidden="true"
                      >
                        play_circle
                      </span>
                      Demo Video
                    </span>
                    <span
                      className="material-symbols-outlined select-none text-[14px]"
                      aria-hidden="true"
                    >
                      open_in_new
                    </span>
                  </a>

                  {selectedSubmission.live_demo_url && (
                    <a
                      href={selectedSubmission.live_demo_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center justify-between gap-2 rounded-lg border border-[#262626] bg-[#0a0a0a] px-3.5 py-2.5 text-xs font-semibold text-white transition-colors hover:border-[#facc15] hover:text-[#facc15]"
                    >
                      <span className="inline-flex items-center gap-2">
                        <span
                          className="material-symbols-outlined select-none text-[16px] text-[#facc15]"
                          aria-hidden="true"
                        >
                          public
                        </span>
                        Live Demo
                      </span>
                      <span
                        className="material-symbols-outlined select-none text-[14px]"
                        aria-hidden="true"
                      >
                        open_in_new
                      </span>
                    </a>
                  )}

                  <a
                    href={selectedSubmission.ppt_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-between gap-2 rounded-lg border border-[#262626] bg-[#0a0a0a] px-3.5 py-2.5 text-xs font-semibold text-white transition-colors hover:border-[#facc15] hover:text-[#facc15]"
                  >
                    <span className="inline-flex items-center gap-2">
                      <span
                        className="material-symbols-outlined select-none text-[16px] text-[#facc15]"
                        aria-hidden="true"
                      >
                        slideshow
                      </span>
                      Pitch Deck
                    </span>
                    <span
                      className="material-symbols-outlined select-none text-[14px]"
                      aria-hidden="true"
                    >
                      open_in_new
                    </span>
                  </a>
                </div>
              </div>

              {/* Description */}
              <div className="space-y-2">
                <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#a3a3a3]">
                  Project Description
                </p>
                <div className="whitespace-pre-wrap break-words rounded-lg border border-[#262626] bg-[#0a0a0a] p-4 text-sm font-normal leading-relaxed text-white">
                  {selectedSubmission.description}
                </div>
              </div>

              {/* Status Controls */}
              <div className="space-y-2.5 border-t border-[#262626] pt-5">
                <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#a3a3a3]">
                  Review Status
                </p>
                <div className="flex flex-wrap gap-2.5">
                  <button
                    type="button"
                    disabled={
                      updatingStatus !== null ||
                      selectedSubmission.status === "under-review"
                    }
                    onClick={() => void handleUpdateStatus("under-review")}
                    className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-white bg-white px-4 text-xs font-bold tracking-tight text-[#0a0a0a] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {updatingStatus === "under-review" ? (
                      <span
                        className="material-symbols-outlined animate-spin select-none text-[16px]"
                        aria-hidden="true"
                      >
                        progress_activity
                      </span>
                    ) : (
                      <span
                        className="material-symbols-outlined select-none text-[16px]"
                        aria-hidden="true"
                      >
                        rate_review
                      </span>
                    )}
                    Mark Under Review
                  </button>

                  <button
                    type="button"
                    disabled={
                      updatingStatus !== null ||
                      selectedSubmission.status === "shortlisted"
                    }
                    onClick={() => void handleUpdateStatus("shortlisted")}
                    className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[#facc15] px-4 text-xs font-bold tracking-tight text-[#0a0a0a] transition-colors hover:bg-[#eab308] disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {updatingStatus === "shortlisted" ? (
                      <span
                        className="material-symbols-outlined animate-spin select-none text-[16px]"
                        aria-hidden="true"
                      >
                        progress_activity
                      </span>
                    ) : (
                      <span
                        className="material-symbols-outlined select-none text-[16px]"
                        aria-hidden="true"
                      >
                        star
                      </span>
                    )}
                    Shortlist Project
                  </button>
                </div>
              </div>

              {/* Score & Private Judge Notes */}
              <div className="space-y-4 border-t border-[#262626] pt-5">
                <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#a3a3a3]">
                  Evaluation (Private to Judges)
                </p>

                <div className="space-y-1.5">
                  <label
                    htmlFor="judge-score"
                    className="block font-mono text-[11px] font-medium uppercase tracking-wider text-[#a3a3a3]"
                  >
                    Score (0 – 100)
                  </label>
                  <input
                    id="judge-score"
                    type="number"
                    min={0}
                    max={100}
                    step={1}
                    value={scoreDraft}
                    onChange={(e) => setScoreDraft(e.target.value)}
                    placeholder="Enter score from 0 to 100"
                    className="h-11 w-40 rounded-lg border border-[#262626] bg-[#0a0a0a] px-3.5 text-sm font-normal text-white placeholder-[#a3a3a3]/50 transition-colors focus:border-[#facc15] focus:outline-none focus:ring-2 focus:ring-[#facc15]/30"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="judge-notes"
                    className="block font-mono text-[11px] font-medium uppercase tracking-wider text-[#a3a3a3]"
                  >
                    Judge Notes
                  </label>
                  <textarea
                    id="judge-notes"
                    rows={4}
                    value={notesDraft}
                    onChange={(e) => setNotesDraft(e.target.value)}
                    placeholder="Private feedback, strengths, follow-up questions for the demo…"
                    className="w-full resize-y rounded-lg border border-[#262626] bg-[#0a0a0a] px-3.5 py-3 text-sm font-normal leading-relaxed text-white placeholder-[#a3a3a3]/50 transition-colors focus:border-[#facc15] focus:outline-none focus:ring-2 focus:ring-[#facc15]/30"
                  />
                </div>

                <button
                  type="button"
                  disabled={savingEvaluation}
                  onClick={() => void handleSaveEvaluation()}
                  className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#facc15] px-5 text-sm font-bold tracking-tight text-[#0a0a0a] transition-colors hover:bg-[#eab308] focus:outline-none focus:ring-2 focus:ring-[#facc15] focus:ring-offset-2 focus:ring-offset-[#141414] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {savingEvaluation ? (
                    <>
                      <span
                        className="material-symbols-outlined animate-spin select-none text-[18px]"
                        aria-hidden="true"
                      >
                        progress_activity
                      </span>
                      Saving evaluation…
                    </>
                  ) : (
                    <>
                      <span
                        className="material-symbols-outlined select-none text-[18px]"
                        aria-hidden="true"
                      >
                        save
                      </span>
                      Save Score &amp; Notes
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
