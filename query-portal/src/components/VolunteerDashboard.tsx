"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { Session } from "@supabase/supabase-js";
import { BrandHeader } from "@/components/BrandHeader";
import { ChatComposer } from "@/components/ChatComposer";
import { ChatMessageList } from "@/components/ChatMessageList";
import { StatusBadge } from "@/components/StatusBadge";
import { SupabaseSetupNotice } from "@/components/SupabaseSetupNotice";
import { VolunteerLogin } from "@/components/VolunteerLogin";
import {
  formatRelativeTime,
  formatShortId,
  getInitials,
} from "@/lib/format";
import {
  getSupabaseClient,
  isSupabaseConfigured,
  logAndExtractSupabaseError,
} from "@/lib/supabase";
import type { Message, Ticket, TicketStatus } from "@/lib/types";

type StatusFilter = "all" | TicketStatus;

function sortTicketsNewestFirst(list: Ticket[]): Ticket[] {
  return [...list].sort(
    (a, b) =>
      new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  );
}

function mergeUniqueMessage(prev: Message[], incoming: Message): Message[] {
  if (prev.some((m) => m.id === incoming.id)) return prev;
  return [...prev, incoming].sort(
    (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
  );
}

function deriveVolunteerName(session: Session): string {
  const metaName = session.user.user_metadata?.full_name;
  if (typeof metaName === "string" && metaName.trim().length > 0) {
    return metaName.trim();
  }
  const email = session.user.email ?? "Volunteer";
  const prefix = email.split("@")[0] ?? "Volunteer";
  return prefix
    .split(/[._-]+/)
    .filter(Boolean)
    .map((part) => part[0].toUpperCase() + part.slice(1))
    .join(" ");
}

export function VolunteerDashboard() {
  const router = useRouter();
  const [authLoading, setAuthLoading] = useState(isSupabaseConfigured);
  const [session, setSession] = useState<Session | null>(null);

  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [ticketsLoading, setTicketsLoading] = useState(false);
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null);
  const selectedTicketIdRef = useRef<string | null>(null);

  const [messages, setMessages] = useState<Message[]>([]);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [unreadTicketIds, setUnreadTicketIds] = useState<Set<string>>(
    () => new Set()
  );

  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [updatingTarget, setUpdatingTarget] = useState<TicketStatus | null>(
    null
  );
  const updatingStatus = updatingTarget !== null;
  const [error, setError] = useState<string | null>(null);
  const [realtimeLive, setRealtimeLive] = useState(false);

  // Track mobile view toggle so small screens can switch cleanly between list & thread
  const [mobileShowThread, setMobileShowThread] = useState(false);

  useEffect(() => {
    selectedTicketIdRef.current = selectedTicketId;
  }, [selectedTicketId]);

  // Auth session bootstrap & listener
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
        if (!mounted) return;
        setSession((current) => current ?? data.session);
      })
      .catch(() => {
        // Leave session as-is if initial bootstrap check fails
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

  const fetchTickets = useCallback(async () => {
    setTicketsLoading(true);
    setError(null);
    try {
      const supabase = getSupabaseClient();
      const { data, error: fetchError } = await supabase
        .from("tickets")
        .select("*")
        .order("created_at", { ascending: false });

      if (fetchError) throw fetchError;
      const list = (data ?? []) as Ticket[];
      setTickets(list);
      setSelectedTicketId((current) => {
        if (current && list.some((t) => t.id === current)) return current;
        return list[0]?.id ?? null;
      });
    } catch (err) {
      const { message } = logAndExtractSupabaseError(
        "VolunteerDashboard",
        "fetchTickets failed",
        err,
        "Failed to load tickets queue."
      );
      setError(message);
    } finally {
      setTicketsLoading(false);
    }
  }, []);

  // Load tickets once signed in & subscribe to live ticket/message notifications
  useEffect(() => {
    if (!isSupabaseConfigured || !session) {
      setTickets([]);
      setSelectedTicketId(null);
      setMessages([]);
      return;
    }

    void fetchTickets();

    const supabase = getSupabaseClient();
    const channel = supabase
      .channel("volunteer-dashboard-global")
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "tickets",
        },
        (payload) => {
          const inserted = payload.new as Ticket;
          setTickets((prev) => {
            if (prev.some((t) => t.id === inserted.id)) return prev;
            return sortTicketsNewestFirst([inserted, ...prev]);
          });
          setSelectedTicketId((current) => current ?? inserted.id);
        }
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "tickets",
        },
        (payload) => {
          const updated = payload.new as Ticket;
          setTickets((prev) =>
            sortTicketsNewestFirst(
              prev.map((t) => (t.id === updated.id ? updated : t))
            )
          );
        }
      )
      .on(
        "postgres_changes",
        {
          event: "DELETE",
          schema: "public",
          table: "tickets",
        },
        (payload) => {
          const deletedId = (payload.old as { id?: string }).id;
          if (!deletedId) return;
          setTickets((prev) => prev.filter((t) => t.id !== deletedId));
          setSelectedTicketId((current) =>
            current === deletedId ? null : current
          );
        }
      )
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "messages",
        },
        (payload) => {
          const incoming = payload.new as Message;
          if (incoming.ticket_id === selectedTicketIdRef.current) {
            setMessages((prev) => mergeUniqueMessage(prev, incoming));
          } else if (incoming.sender_role === "student") {
            setUnreadTicketIds((prev) => {
              const next = new Set(prev);
              next.add(incoming.ticket_id);
              return next;
            });
          }
        }
      )
      .subscribe((status) => {
        setRealtimeLive(status === "SUBSCRIBED");
      });

    return () => {
      void supabase.removeChannel(channel);
      setRealtimeLive(false);
    };
  }, [session, fetchTickets]);

  // Fetch messages for the currently selected ticket
  useEffect(() => {
    if (!isSupabaseConfigured || !session || !selectedTicketId) {
      setMessages([]);
      return;
    }

    let cancelled = false;

    const loadThread = async () => {
      setMessagesLoading(true);
      setUnreadTicketIds((prev) => {
        if (!prev.has(selectedTicketId)) return prev;
        const next = new Set(prev);
        next.delete(selectedTicketId);
        return next;
      });

      try {
        const supabase = getSupabaseClient();
        const { data, error: fetchError } = await supabase
          .from("messages")
          .select("*")
          .eq("ticket_id", selectedTicketId)
          .order("created_at", { ascending: true });

        if (cancelled) return;
        if (fetchError) {
          setError(fetchError.message || "Failed to load conversation.");
        } else {
          setMessages((data ?? []) as Message[]);
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : "Failed to load conversation."
          );
        }
      } finally {
        if (!cancelled) setMessagesLoading(false);
      }
    };

    void loadThread();

    return () => {
      cancelled = true;
    };
  }, [session, selectedTicketId]);

  const selectedTicket = useMemo(
    () => tickets.find((t) => t.id === selectedTicketId) ?? null,
    [tickets, selectedTicketId]
  );

  const counts = useMemo(() => {
    return {
      all: tickets.length,
      open: tickets.filter((t) => t.status === "open").length,
      "in-progress": tickets.filter((t) => t.status === "in-progress").length,
      resolved: tickets.filter((t) => t.status === "resolved").length,
    };
  }, [tickets]);

  const filteredTickets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tickets.filter((t) => {
      if (statusFilter !== "all" && t.status !== statusFilter) return false;
      if (!q) return true;
      return (
        t.student_name.toLowerCase().includes(q) ||
        t.student_email.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q) ||
        t.id.toLowerCase().includes(q)
      );
    });
  }, [tickets, statusFilter, searchQuery]);

  const handleSelectTicket = (ticketId: string) => {
    setSelectedTicketId(ticketId);
    setMobileShowThread(true);
    setError(null);
  };

  const handleSendReply = async (text: string) => {
    if (!selectedTicket || !session) return;
    setError(null);

    const supabase = getSupabaseClient();
    const volunteerName = deriveVolunteerName(session);

    const { data, error: insertError } = await supabase
      .from("messages")
      .insert({
        ticket_id: selectedTicket.id,
        sender_role: "volunteer",
        sender_name: volunteerName,
        content: text,
      })
      .select("*")
      .single();

    if (insertError) {
      const { message } = logAndExtractSupabaseError(
        "VolunteerDashboard",
        "handleSendReply failed",
        insertError,
        "Failed to send reply."
      );
      setError(message);
      throw insertError;
    }

    if (data) {
      setMessages((prev) => mergeUniqueMessage(prev, data as Message));
    }

    // Optimistically reflect status bump (matches DB trigger)
    if (selectedTicket.status === "open") {
      setTickets((prev) =>
        prev.map((t) =>
          t.id === selectedTicket.id ? { ...t, status: "in-progress" } : t
        )
      );
    }
  };

  const handleUpdateStatus = async (nextStatus: TicketStatus) => {
    if (!selectedTicket || updatingTarget !== null) return;
    setUpdatingTarget(nextStatus);
    setError(null);

    try {
      const supabase = getSupabaseClient();

      // Confirm volunteer session is active so the UPDATE runs as `authenticated`
      const { data: sessionData, error: sessionError } =
        await supabase.auth.getSession();

      if (sessionError) {
        throw sessionError;
      }

      if (!sessionData.session) {
        setSession(null);
        setError("Your volunteer session has expired. Please sign in again.");
        return;
      }

      const { data, error: updateError } = await supabase
        .from("tickets")
        .update({
          status: nextStatus,
          updated_at: new Date().toISOString(),
        })
        .eq("id", selectedTicket.id)
        .select("*")
        .maybeSingle();

      if (updateError) {
        throw updateError;
      }

      if (!data) {
        const msg =
          "No rows were updated. Ensure the authenticated role has UPDATE permission and an RLS UPDATE policy on public.tickets.";
        console.error("[VolunteerDashboard] tickets.update returned 0 rows", {
          ticketId: selectedTicket.id,
          nextStatus,
        });
        setError(msg);
        return;
      }

      const updated = data as Ticket;
      setTickets((prev) =>
        sortTicketsNewestFirst(
          prev.map((t) => (t.id === updated.id ? updated : t))
        )
      );
    } catch (err) {
      const { message, code } = logAndExtractSupabaseError(
        "VolunteerDashboard",
        `tickets.update (${nextStatus}) failed`,
        err,
        "Could not update ticket status."
      );
      if (code === "42501") {
        setError(
          `${message} — Run GRANT UPDATE ON TABLE public.tickets TO authenticated; and verify your RLS UPDATE policy in Supabase SQL Editor.`
        );
      } else {
        setError(message);
      }
    } finally {
      setUpdatingTarget(null);
    }
  };

  const handleSignOut = async () => {
    const supabase = getSupabaseClient();
    await supabase.auth.signOut();
    setSession(null);
    router.refresh();
  };

  const headerRightSlot = session ? (
    <div className="flex items-center gap-2">
      <span
        className="hidden items-center gap-1.5 rounded-sm border border-[#262626] bg-[#141414] px-2.5 py-1 font-mono text-[10px] uppercase tracking-wider text-[#a3a3a3] md:inline-flex"
        title="Supabase Realtime connection"
      >
        <span
          className={`h-2 w-2 rounded-full ${
            realtimeLive ? "animate-pulse bg-[#facc15]" : "bg-[#525252]"
          }`}
        />
        {realtimeLive ? "Live Queue" : "Syncing"}
      </span>
      <button
        type="button"
        onClick={handleSignOut}
        className="inline-flex items-center gap-1.5 rounded-md border border-[#262626] bg-[#141414] px-3 py-1.5 text-xs font-medium text-white transition-colors hover:border-[#facc15] hover:text-[#facc15]"
      >
        <span
          className="material-symbols-outlined select-none text-[16px]"
          aria-hidden="true"
        >
          logout
        </span>
        <span>Sign Out</span>
      </button>
    </div>
  ) : undefined;

  return (
    <div className="flex min-h-screen flex-col bg-[#0a0a0a]">
      <BrandHeader rightSlot={headerRightSlot} />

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
              Verifying session…
            </span>
          </div>
        ) : !session ? (
          <VolunteerLogin onLoginSuccess={handleLoginSuccess} />
        ) : (
          /* ================= TWO-COLUMN DASHBOARD ================= */
          <div className="grid h-[calc(100vh-4rem)] w-full grid-cols-1 md:grid-cols-[360px_1fr] lg:grid-cols-[390px_1fr]">
            {/* LEFT SIDEBAR: LIVE TICKET LIST */}
            <aside
              className={`flex min-h-0 flex-col border-r border-[#262626] bg-[#141414] ${
                mobileShowThread ? "hidden md:flex" : "flex"
              }`}
            >
              {/* Sidebar Header */}
              <div className="space-y-3 border-b border-[#262626] p-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h1 className="font-display text-lg font-bold tracking-tight text-white">
                      Query Queue
                    </h1>
                    <p className="font-mono text-[11px] font-light uppercase tracking-wider text-[#a3a3a3]">
                      {counts.open} open · {counts["in-progress"]} active
                    </p>
                  </div>
                  <span className="rounded-sm border border-[#262626] bg-[#0a0a0a] px-2 py-1 font-mono text-xs font-semibold text-[#facc15]">
                    {counts.all}
                  </span>
                </div>

                {/* Search Input */}
                <div className="relative">
                  <span
                    className="material-symbols-outlined pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 select-none text-[18px] text-[#a3a3a3]"
                    aria-hidden="true"
                  >
                    search
                  </span>
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search name, email, category, ID…"
                    aria-label="Search tickets"
                    className="h-9 w-full rounded-md border border-[#262626] bg-[#0a0a0a] pl-9 pr-3 text-xs font-normal text-white placeholder-[#a3a3a3]/70 transition-colors focus:border-[#facc15] focus:outline-none focus:ring-2 focus:ring-[#facc15]/30"
                  />
                </div>

                {/* Status Filter Pills */}
                <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                  <span
                    className="material-symbols-outlined shrink-0 select-none text-[16px] text-[#a3a3a3]"
                    aria-hidden="true"
                  >
                    filter_list
                  </span>
                  {(
                    [
                      { key: "all", label: "All" },
                      { key: "open", label: "Open" },
                      { key: "in-progress", label: "In Prog" },
                      { key: "resolved", label: "Resolved" },
                    ] as const
                  ).map((tab) => {
                    const active = statusFilter === tab.key;
                    return (
                      <button
                        key={tab.key}
                        type="button"
                        onClick={() => setStatusFilter(tab.key)}
                        className={`inline-flex shrink-0 items-center gap-1.5 rounded-sm border px-2.5 py-1 font-mono text-[10px] font-semibold uppercase tracking-wider transition-colors ${
                          active
                            ? "border-[#facc15] bg-[#facc15] text-[#0a0a0a]"
                            : "border-[#262626] bg-[#0a0a0a] text-[#a3a3a3] hover:border-[#facc15]/60 hover:text-white"
                        }`}
                      >
                        {tab.label}
                        <span className={active ? "text-[#0a0a0a]/80" : "text-[#a3a3a3]/70"}>
                          {counts[tab.key]}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Ticket Items */}
              <div className="atc-scroll flex-1 divide-y divide-[#262626] overflow-y-auto">
                {ticketsLoading ? (
                  <div className="flex items-center justify-center p-10 text-[#a3a3a3]">
                    <span
                      className="material-symbols-outlined mr-2 animate-spin select-none text-[18px] text-[#facc15]"
                      aria-hidden="true"
                    >
                      progress_activity
                    </span>
                    <span className="text-xs font-light italic text-[#a3a3a3]">
                      Loading tickets…
                    </span>
                  </div>
                ) : filteredTickets.length === 0 ? (
                  <div className="flex flex-col items-center justify-center gap-2 px-6 py-14 text-center">
                    <span
                      className="material-symbols-outlined select-none text-[32px] text-[#a3a3a3]/40"
                      aria-hidden="true"
                    >
                      inbox
                    </span>
                    <p className="text-sm font-medium italic text-white">
                      No tickets found
                    </p>
                    <p className="text-xs font-light italic text-[#a3a3a3]">
                      {tickets.length === 0
                        ? "New student queries will appear here live."
                        : "Try clearing your search or status filter."}
                    </p>
                  </div>
                ) : (
                  filteredTickets.map((ticket) => {
                    const isSelected = ticket.id === selectedTicketId;
                    const hasUnread = unreadTicketIds.has(ticket.id);

                    return (
                      <button
                        key={ticket.id}
                        type="button"
                        onClick={() => handleSelectTicket(ticket.id)}
                        className={`relative flex w-full flex-col gap-2 px-4 py-3.5 text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#facc15] ${
                          isSelected
                            ? "bg-[#1f1f1f]"
                            : "bg-transparent hover:bg-[#1f1f1f]/60"
                        }`}
                      >
                        {/* Active yellow indicator bar */}
                        {isSelected && (
                          <span className="absolute inset-y-0 left-0 w-1 bg-[#facc15]" />
                        )}

                        <div className="flex items-start justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-2">
                            {hasUnread && (
                              <span
                                className="h-2 w-2 shrink-0 rounded-full bg-[#facc15]"
                                title="New student message"
                              />
                            )}
                            <span className="truncate text-sm font-semibold text-white">
                              {ticket.student_name}
                            </span>
                          </div>
                          <span className="shrink-0 font-mono text-[10px] font-light text-[#a3a3a3]">
                            {formatRelativeTime(ticket.created_at)}
                          </span>
                        </div>

                        <p className="truncate text-xs font-light text-[#a3a3a3]">
                          {ticket.student_email}
                        </p>

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                          <div className="flex items-center gap-1.5">
                            <StatusBadge status={ticket.status} compact />
                            <span className="rounded-sm border border-[#262626] bg-[#0a0a0a] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[#a3a3a3]">
                              {ticket.category}
                            </span>
                          </div>
                          <span className="font-mono text-[10px] font-light text-[#a3a3a3]">
                            #{formatShortId(ticket.id)}
                          </span>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>

              {/* Signed-in Volunteer Footer */}
              <div className="border-t border-[#262626] bg-[#0a0a0a] px-4 py-3">
                <p className="truncate font-mono text-[11px] font-light italic text-[#a3a3a3]">
                  Signed in as{" "}
                  <span className="font-medium not-italic text-white">
                    {session.user.email}
                  </span>
                </p>
              </div>
            </aside>

            {/* RIGHT PANEL: LIVE CHAT THREAD */}
            <section
              className={`min-h-0 flex-col bg-[#0a0a0a] ${
                mobileShowThread ? "flex" : "hidden md:flex"
              }`}
            >
              {!selectedTicket ? (
                <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
                  <div className="flex h-12 w-12 items-center justify-center rounded-lg border border-[#262626] bg-[#141414] text-[#facc15]">
                    <span
                      className="material-symbols-outlined select-none text-[26px]"
                      aria-hidden="true"
                    >
                      inbox
                    </span>
                  </div>
                  <h2 className="font-display text-xl font-bold tracking-tight text-white">
                    Select a ticket to respond
                  </h2>
                  <p className="max-w-sm text-sm font-light italic text-[#a3a3a3]">
                    Choose any student query from the left sidebar to inspect
                    its history and send live replies.
                  </p>
                </div>
              ) : (
                <>
                  {/* Thread Header */}
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#262626] bg-[#141414] px-4 py-3.5 sm:px-6">
                    <div className="flex min-w-0 items-center gap-3">
                      <button
                        type="button"
                        onClick={() => setMobileShowThread(false)}
                        aria-label="Back to ticket queue"
                        className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-[#262626] bg-[#0a0a0a] text-white transition-colors hover:border-[#facc15] hover:text-[#facc15] md:hidden"
                      >
                        <span
                          className="material-symbols-outlined select-none text-[18px]"
                          aria-hidden="true"
                        >
                          arrow_back
                        </span>
                      </button>

                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#262626] bg-[#0a0a0a] font-mono text-xs font-bold text-[#facc15]">
                        {getInitials(selectedTicket.student_name)}
                      </div>

                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="truncate font-display text-base font-bold tracking-tight text-white">
                            {selectedTicket.student_name}
                          </h2>
                          <StatusBadge status={selectedTicket.status} compact />
                          <span className="rounded-sm border border-[#262626] bg-[#0a0a0a] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[#a3a3a3]">
                            {selectedTicket.category}
                          </span>
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs font-light text-[#a3a3a3]">
                          <span className="inline-flex items-center gap-1 truncate">
                            <span
                              className="material-symbols-outlined shrink-0 select-none text-[14px]"
                              aria-hidden="true"
                            >
                              mail
                            </span>
                            {selectedTicket.student_email}
                          </span>
                          <span className="inline-flex items-center gap-1 font-mono text-[11px] font-light text-[#a3a3a3]">
                            <span
                              className="material-symbols-outlined shrink-0 select-none text-[14px]"
                              aria-hidden="true"
                            >
                              schedule
                            </span>
                            {formatRelativeTime(selectedTicket.created_at)}
                          </span>
                          <span className="font-mono text-[11px] font-light text-[#a3a3a3]">
                            #{formatShortId(selectedTicket.id)}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {selectedTicket.status === "open" && (
                        <button
                          type="button"
                          disabled={updatingStatus}
                          onClick={() => void handleUpdateStatus("in-progress")}
                          className="inline-flex h-9 items-center gap-1.5 rounded-md border border-[#262626] bg-[#0a0a0a] px-3 text-xs font-semibold text-white transition-colors hover:border-white hover:bg-[#1f1f1f] focus:outline-none focus:ring-2 focus:ring-[#facc15] disabled:opacity-50"
                        >
                          {updatingTarget === "in-progress" && (
                            <span
                              className="material-symbols-outlined animate-spin select-none text-[15px] text-[#facc15]"
                              aria-hidden="true"
                            >
                              progress_activity
                            </span>
                          )}
                          Mark In Progress
                        </button>
                      )}

                      {selectedTicket.status !== "resolved" ? (
                        <button
                          type="button"
                          disabled={updatingStatus}
                          onClick={() => void handleUpdateStatus("resolved")}
                          className="inline-flex h-9 items-center gap-1.5 rounded-md bg-[#facc15] px-3.5 text-xs font-bold tracking-tight text-[#0a0a0a] transition-colors hover:bg-[#eab308] focus:outline-none focus:ring-2 focus:ring-[#facc15] focus:ring-offset-2 focus:ring-offset-[#141414] disabled:opacity-60"
                        >
                          {updatingTarget === "resolved" ? (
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
                              mark_chat_read
                            </span>
                          )}
                          Mark as Resolved
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={updatingStatus}
                          onClick={() => void handleUpdateStatus("open")}
                          className="inline-flex h-9 items-center gap-1.5 rounded-md border border-[#262626] bg-[#0a0a0a] px-3.5 text-xs font-semibold text-[#facc15] transition-colors hover:border-[#facc15] disabled:opacity-60"
                        >
                          {updatingTarget === "open" ? (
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
                              refresh
                            </span>
                          )}
                          Reopen Ticket
                        </button>
                      )}
                    </div>
                  </div>

                  {error && (
                    <div
                      role="alert"
                      className="flex items-start justify-between gap-3 border-b border-[#facc15] bg-[#141414] px-4 py-3 text-xs text-white sm:px-6"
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
                        className="shrink-0 font-mono text-[10px] uppercase tracking-wider text-[#a3a3a3] transition-colors hover:text-[#facc15]"
                      >
                        Dismiss
                      </button>
                    </div>
                  )}

                  {/* Message Thread */}
                  <div className="flex min-h-0 flex-1 flex-col">
                    <ChatMessageList
                      messages={messages}
                      viewerRole="volunteer"
                      loading={messagesLoading}
                      emptyLabel="No messages in this thread yet."
                    />
                  </div>

                  {/* Reply Composer */}
                  <ChatComposer
                    placeholder={`Reply to ${selectedTicket.student_name} as ATC Volunteer…`}
                    disabled={selectedTicket.status === "resolved"}
                    disabledReason={
                      selectedTicket.status === "resolved"
                        ? "Ticket is resolved. Reopen to send additional replies."
                        : undefined
                    }
                    onSend={handleSendReply}
                  />
                </>
              )}
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
