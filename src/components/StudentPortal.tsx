"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { BrandHeader } from "@/components/BrandHeader";
import { ChatComposer } from "@/components/ChatComposer";
import { ChatMessageList } from "@/components/ChatMessageList";
import { StatusBadge } from "@/components/StatusBadge";
import { SupabaseSetupNotice } from "@/components/SupabaseSetupNotice";
import { formatShortId } from "@/lib/format";
import { getSupabaseClient, isSupabaseConfigured } from "@/lib/supabase";
import {
  STORAGE_TICKET_ID_KEY,
  TICKET_CATEGORIES,
  type Message,
  type Ticket,
  type TicketCategory,
} from "@/lib/types";

function mergeUniqueMessage(prev: Message[], incoming: Message): Message[] {
  if (prev.some((m) => m.id === incoming.id)) return prev;
  return [...prev, incoming].sort(
    (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
  );
}

interface SupabaseErrorLike {
  code?: string;
  message?: string;
  details?: string | null;
  hint?: string | null;
}

function logAndExtractSupabaseError(
  context: string,
  err: unknown,
  fallback: string
): string {
  if (err && typeof err === "object") {
    const e = err as SupabaseErrorLike;
    const summary = {
      code: e.code ?? null,
      message: e.message ?? null,
      details: e.details ?? null,
      hint: e.hint ?? null,
    };
    console.error(`[StudentPortal] ${context}: ${JSON.stringify(summary)}`, summary);
    if (typeof e.message === "string" && e.message.trim().length > 0) {
      return e.message;
    }
  } else {
    console.error(`[StudentPortal] ${context}:`, err);
  }
  return fallback;
}

export function StudentPortal() {
  const [initializing, setInitializing] = useState(isSupabaseConfigured);
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [realtimeStatus, setRealtimeStatus] = useState<
    "connecting" | "live" | "offline"
  >("connecting");
  const [copiedId, setCopiedId] = useState(false);
  const [confirmNew, setConfirmNew] = useState(false);

  // Form fields
  const [studentName, setStudentName] = useState("");
  const [studentEmail, setStudentEmail] = useState("");
  const [category, setCategory] = useState<TicketCategory>("Registration");
  const [initialQuestion, setInitialQuestion] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadExistingTicket = useCallback(async (ticketId: string) => {
    const supabase = getSupabaseClient();

    const { data: ticketData, error: ticketError } = await supabase
      .from("tickets")
      .select("*")
      .eq("id", ticketId)
      .maybeSingle();

    if (ticketError) {
      throw ticketError;
    }

    if (!ticketData) {
      window.localStorage.removeItem(STORAGE_TICKET_ID_KEY);
      setTicket(null);
      setMessages([]);
      return;
    }

    const { data: messageData, error: messageError } = await supabase
      .from("messages")
      .select("*")
      .eq("ticket_id", ticketId)
      .order("created_at", { ascending: true });

    if (messageError) {
      throw messageError;
    }

    setTicket(ticketData as Ticket);
    setMessages((messageData ?? []) as Message[]);
  }, []);

  // Restore saved ticket from localStorage on mount
  useEffect(() => {
    if (!isSupabaseConfigured) {
      setInitializing(false);
      return;
    }

    const savedId = window.localStorage.getItem(STORAGE_TICKET_ID_KEY);
    if (!savedId) {
      setInitializing(false);
      return;
    }

    loadExistingTicket(savedId)
      .catch((err) => {
        const msg = logAndExtractSupabaseError(
          "restore ticket failed",
          err,
          "Could not restore your previous ticket. Check your connection or start a new query."
        );
        setError(msg);
      })
      .finally(() => {
        setInitializing(false);
      });
  }, [loadExistingTicket]);

  // Subscribe to Supabase Realtime updates for the active ticket & its messages
  useEffect(() => {
    if (!isSupabaseConfigured || !ticket?.id) return;

    const supabase = getSupabaseClient();
    const ticketId = ticket.id;
    setRealtimeStatus("connecting");

    const channel = supabase
      .channel(`student-ticket-${ticketId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "messages",
          filter: `ticket_id=eq.${ticketId}`,
        },
        (payload) => {
          const incoming = payload.new as Message;
          setMessages((prev) => mergeUniqueMessage(prev, incoming));
        }
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "tickets",
          filter: `id=eq.${ticketId}`,
        },
        (payload) => {
          const updated = payload.new as Ticket;
          setTicket(updated);
        }
      )
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          setRealtimeStatus("live");
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          setRealtimeStatus("offline");
        }
      });

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [ticket?.id]);

  const handleCreateTicket = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedName = studentName.trim();
    const trimmedEmail = studentEmail.trim();
    const trimmedQuestion = initialQuestion.trim();

    if (!trimmedName || !trimmedEmail || !trimmedQuestion) {
      setError("Please fill in your name, email, and initial question.");
      return;
    }

    setSubmitting(true);
    let stage = "tickets.insert";
    try {
      const supabase = getSupabaseClient();

      const { data: createdTicket, error: ticketError } = await supabase
        .from("tickets")
        .insert({
          student_name: trimmedName,
          student_email: trimmedEmail,
          category,
          status: "open",
        })
        .select("*")
        .single();

      if (ticketError || !createdTicket) {
        throw ticketError ?? new Error("Failed to create support ticket.");
      }

      const newTicket = createdTicket as Ticket;
      stage = "messages.insert";

      const { data: createdMessage, error: messageError } = await supabase
        .from("messages")
        .insert({
          ticket_id: newTicket.id,
          sender_role: "student",
          sender_name: trimmedName,
          content: trimmedQuestion,
        })
        .select("*")
        .single();

      if (messageError || !createdMessage) {
        throw messageError ?? new Error("Failed to send initial message.");
      }

      window.localStorage.setItem(STORAGE_TICKET_ID_KEY, newTicket.id);
      setTicket(newTicket);
      setMessages([createdMessage as Message]);
      setInitialQuestion("");
    } catch (err) {
      const msg = logAndExtractSupabaseError(
        `${stage} failed`,
        err,
        "Something went wrong submitting your query."
      );
      setError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSendMessage = async (text: string) => {
    if (!ticket) return;
    setError(null);

    const supabase = getSupabaseClient();
    const { data, error: insertError } = await supabase
      .from("messages")
      .insert({
        ticket_id: ticket.id,
        sender_role: "student",
        sender_name: ticket.student_name,
        content: text,
      })
      .select("*")
      .single();

    if (insertError) {
      const msg = logAndExtractSupabaseError(
        "handleSendMessage failed",
        insertError,
        "Failed to send message."
      );
      setError(msg);
      throw insertError;
    }

    if (data) {
      setMessages((prev) => mergeUniqueMessage(prev, data as Message));
    }
  };

  const handleResetTicket = () => {
    window.localStorage.removeItem(STORAGE_TICKET_ID_KEY);
    setTicket(null);
    setMessages([]);
    setConfirmNew(false);
    setError(null);
  };

  const handleCopyId = async () => {
    if (!ticket) return;
    try {
      await navigator.clipboard.writeText(ticket.id);
      setCopiedId(true);
      setTimeout(() => setCopiedId(false), 1800);
    } catch {
      // Clipboard may be unavailable in insecure contexts
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#0a0a0a]">
      <BrandHeader />

      <main className="flex flex-1 flex-col">
        {!isSupabaseConfigured ? (
          <div className="px-4">
            <SupabaseSetupNotice context="student" />
          </div>
        ) : initializing ? (
          <div className="flex flex-1 items-center justify-center p-12 text-[#a3a3a3]">
            <span
              className="material-symbols-outlined mr-2.5 animate-spin select-none text-[20px] text-[#facc15]"
              aria-hidden="true"
            >
              progress_activity
            </span>
            <span className="text-sm font-light italic text-[#a3a3a3]">
              Restoring your session…
            </span>
          </div>
        ) : !ticket ? (
          /* ================= STUDENT QUERY FORM ================= */
          <section className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center px-4 py-10 sm:px-6 sm:py-14">
            <div className="mb-7 space-y-2.5">
              <p className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-[#facc15]">
                No Login Required · Live Chat
              </p>
              <h1 className="font-display text-3xl font-bold tracking-tight text-white sm:text-4xl">
                Ask ATC Club a Question
              </h1>
              <p className="text-sm font-light leading-relaxed text-[#a3a3a3] sm:text-base">
                Submit your AHACKS 2.0 query below and jump straight into a live
                chat thread with an on-duty volunteer.
              </p>
            </div>

            {error && (
              <div
                role="alert"
                className="mb-5 flex items-start gap-3 rounded-lg border border-[#facc15] bg-[#141414] px-4 py-3 text-sm text-white"
              >
                <span
                  className="material-symbols-outlined mt-0.5 shrink-0 select-none text-[18px] text-[#facc15]"
                  aria-hidden="true"
                >
                  error
                </span>
                <span>{error}</span>
              </div>
            )}

            <form
              onSubmit={handleCreateTicket}
              className="space-y-5 rounded-xl border border-[#262626] bg-[#141414] p-5 sm:p-8"
            >
              <div className="grid gap-5 sm:grid-cols-2">
                <div className="space-y-2">
                  <label
                    htmlFor="student-name"
                    className="flex items-center gap-1.5 font-mono text-xs font-medium uppercase tracking-wider text-[#a3a3a3]"
                  >
                    <span
                      className="material-symbols-outlined select-none text-[15px] text-[#facc15]"
                      aria-hidden="true"
                    >
                      person
                    </span>
                    Student Name
                  </label>
                  <input
                    id="student-name"
                    type="text"
                    required
                    value={studentName}
                    onChange={(e) => setStudentName(e.target.value)}
                    placeholder="e.g. Aarav Sharma"
                    className="h-11 w-full rounded-lg border border-[#262626] bg-[#0a0a0a] px-3.5 text-sm font-normal text-white placeholder-[#a3a3a3]/60 transition-colors focus:border-[#facc15] focus:outline-none focus:ring-2 focus:ring-[#facc15]/30"
                  />
                </div>

                <div className="space-y-2">
                  <label
                    htmlFor="student-email"
                    className="flex items-center gap-1.5 font-mono text-xs font-medium uppercase tracking-wider text-[#a3a3a3]"
                  >
                    <span
                      className="material-symbols-outlined select-none text-[15px] text-[#facc15]"
                      aria-hidden="true"
                    >
                      mail
                    </span>
                    Email Address
                  </label>
                  <input
                    id="student-email"
                    type="email"
                    required
                    value={studentEmail}
                    onChange={(e) => setStudentEmail(e.target.value)}
                    placeholder="you@college.edu"
                    className="h-11 w-full rounded-lg border border-[#262626] bg-[#0a0a0a] px-3.5 text-sm font-normal text-white placeholder-[#a3a3a3]/60 transition-colors focus:border-[#facc15] focus:outline-none focus:ring-2 focus:ring-[#facc15]/30"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <span
                  id="query-category-label"
                  className="flex items-center gap-1.5 font-mono text-xs font-medium uppercase tracking-wider text-[#a3a3a3]"
                >
                  <span
                    className="material-symbols-outlined select-none text-[15px] text-[#facc15]"
                    aria-hidden="true"
                  >
                    label
                  </span>
                  Category
                </span>
                <div
                  className="flex flex-wrap gap-2"
                  role="radiogroup"
                  aria-labelledby="query-category-label"
                >
                  {TICKET_CATEGORIES.map((item) => {
                    const active = category === item;
                    return (
                      <button
                        key={item}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => setCategory(item)}
                        className={`rounded-md border px-3 py-2 text-xs font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-[#facc15] ${
                          active
                            ? "border-[#facc15] bg-[#facc15] text-[#0a0a0a]"
                            : "border-[#262626] bg-[#0a0a0a] text-[#a3a3a3] hover:border-[#facc15]/60 hover:text-white"
                        }`}
                      >
                        {item}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2">
                <label
                  htmlFor="initial-question"
                  className="block font-mono text-xs font-medium uppercase tracking-wider text-[#a3a3a3]"
                >
                  Initial Question
                </label>
                <textarea
                  id="initial-question"
                  required
                  rows={4}
                  value={initialQuestion}
                  onChange={(e) => setInitialQuestion(e.target.value)}
                  placeholder="Describe your issue clearly so our volunteer can help fast…"
                  className="w-full resize-none rounded-lg border border-[#262626] bg-[#0a0a0a] px-3.5 py-3 text-sm font-normal leading-relaxed text-white placeholder-[#a3a3a3]/60 transition-colors focus:border-[#facc15] focus:outline-none focus:ring-2 focus:ring-[#facc15]/30"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-[#facc15] px-5 text-sm font-bold tracking-tight text-[#0a0a0a] transition-colors hover:bg-[#eab308] focus:outline-none focus:ring-2 focus:ring-[#facc15] focus:ring-offset-2 focus:ring-offset-[#141414] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {submitting ? (
                  <>
                    <span
                      className="material-symbols-outlined animate-spin select-none text-[18px]"
                      aria-hidden="true"
                    >
                      progress_activity
                    </span>
                    Opening live chat…
                  </>
                ) : (
                  <>
                    Start Live Chat
                    <span
                      className="material-symbols-outlined select-none text-[18px]"
                      aria-hidden="true"
                    >
                      arrow_forward
                    </span>
                  </>
                )}
              </button>
            </form>
          </section>
        ) : (
          /* ================= STUDENT REAL-TIME CHAT ================= */
          <section className="mx-auto flex h-[calc(100vh-4rem)] w-full max-w-4xl flex-col px-0 py-0 sm:px-6 sm:py-6">
            <div className="flex flex-1 flex-col overflow-hidden border-[#262626] bg-[#141414] sm:rounded-xl sm:border">
              {/* Chat Header */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#262626] bg-[#141414] px-4 py-3.5 sm:px-6">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge status={ticket.status} />
                    <span className="rounded-sm border border-[#262626] bg-[#0a0a0a] px-2 py-0.5 font-mono text-[11px] font-medium text-[#a3a3a3]">
                      {ticket.category}
                    </span>
                    <button
                      type="button"
                      onClick={handleCopyId}
                      title="Copy full ticket ID"
                      className="inline-flex items-center gap-1 rounded-sm border border-[#262626] bg-[#0a0a0a] px-2 py-0.5 font-mono text-[11px] font-light text-[#a3a3a3] transition-colors hover:border-[#facc15] hover:text-white"
                    >
                      #{formatShortId(ticket.id)}
                      {copiedId ? (
                        <span
                          className="material-symbols-outlined select-none text-[14px] text-[#facc15]"
                          aria-hidden="true"
                        >
                          check
                        </span>
                      ) : (
                        <span
                          className="material-symbols-outlined select-none text-[14px]"
                          aria-hidden="true"
                        >
                          content_copy
                        </span>
                      )}
                    </button>
                  </div>
                  <p className="truncate text-xs font-light text-[#a3a3a3]">
                    Chatting as{" "}
                    <span className="font-medium text-white">
                      {ticket.student_name}
                    </span>{" "}
                    ({ticket.student_email})
                  </p>
                </div>

                <div className="flex items-center gap-2.5">
                  <span
                    className="inline-flex items-center gap-1.5 rounded-sm border border-[#262626] bg-[#0a0a0a] px-2.5 py-1 font-mono text-[10px] uppercase tracking-wider text-[#a3a3a3]"
                    title="Supabase Realtime status"
                  >
                    <span
                      className={`h-2 w-2 rounded-full ${
                        realtimeStatus === "live"
                          ? "animate-pulse bg-[#facc15]"
                          : realtimeStatus === "connecting"
                            ? "bg-white"
                            : "bg-[#525252]"
                      }`}
                    />
                    {realtimeStatus === "live"
                      ? "Live"
                      : realtimeStatus === "connecting"
                        ? "Syncing"
                        : "Offline"}
                  </span>

                  {ticket.status === "resolved" || confirmNew ? (
                    <div className="flex items-center gap-1.5">
                      {confirmNew && ticket.status !== "resolved" && (
                        <button
                          type="button"
                          onClick={() => setConfirmNew(false)}
                          className="rounded-md border border-[#262626] bg-[#0a0a0a] px-2.5 py-1.5 text-xs font-medium text-[#a3a3a3] transition-colors hover:text-white"
                        >
                          Cancel
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={handleResetTicket}
                        className="inline-flex items-center gap-1.5 rounded-md bg-[#facc15] px-3 py-1.5 text-xs font-bold tracking-tight text-[#0a0a0a] transition-colors hover:bg-[#eab308]"
                      >
                        <span
                          className="material-symbols-outlined select-none text-[16px]"
                          aria-hidden="true"
                        >
                          add_comment
                        </span>
                        New Query
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmNew(true)}
                      className="inline-flex items-center gap-1.5 rounded-md border border-[#262626] bg-[#0a0a0a] px-3 py-1.5 text-xs font-medium text-[#a3a3a3] transition-colors hover:border-[#facc15] hover:text-[#facc15]"
                    >
                      <span
                        className="material-symbols-outlined select-none text-[15px]"
                        aria-hidden="true"
                      >
                        refresh
                      </span>
                      <span className="hidden sm:inline">New Query</span>
                    </button>
                  )}
                </div>
              </div>

              {error && (
                <div
                  role="alert"
                  className="flex items-center gap-2 border-b border-[#facc15]/50 bg-[#0a0a0a] px-4 py-2.5 text-xs text-white sm:px-6"
                >
                  <span
                    className="material-symbols-outlined shrink-0 select-none text-[18px] text-[#facc15]"
                    aria-hidden="true"
                  >
                    error
                  </span>
                  <span>{error}</span>
                </div>
              )}

              {ticket.status === "resolved" && (
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#262626] bg-[#0a0a0a] px-4 py-3 text-xs sm:px-6">
                  <div className="flex items-center gap-2 italic text-white">
                    <span
                      className="material-symbols-outlined shrink-0 select-none text-[18px] text-[#facc15]"
                      aria-hidden="true"
                    >
                      check_circle
                    </span>
                    <span>
                      This query has been marked as{" "}
                      <strong className="font-semibold not-italic">
                        Resolved
                      </strong>{" "}
                      by ATC Club.
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleResetTicket}
                    className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#facc15] underline-offset-4 hover:underline"
                  >
                    Ask another question →
                  </button>
                </div>
              )}

              {/* Messages */}
              <div className="flex min-h-0 flex-1 flex-col bg-[#0a0a0a]">
                <ChatMessageList
                  messages={messages}
                  viewerRole="student"
                  emptyLabel="Your ticket is open! An ATC volunteer will join shortly."
                />
              </div>

              {/* Composer */}
              <ChatComposer
                placeholder={
                  ticket.status === "resolved"
                    ? "Ticket resolved — click New Query to start a new chat"
                    : "Write a reply to ATC volunteers…"
                }
                disabled={ticket.status === "resolved"}
                disabledReason={
                  ticket.status === "resolved"
                    ? "This conversation is closed."
                    : undefined
                }
                onSend={handleSendMessage}
              />
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
