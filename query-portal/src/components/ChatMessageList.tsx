"use client";

import { useEffect, useRef } from "react";
import { formatTime } from "@/lib/format";
import type { Message, SenderRole } from "@/lib/types";

interface ChatMessageListProps {
  messages: Message[];
  viewerRole: SenderRole;
  loading?: boolean;
  emptyLabel?: string;
}

export function ChatMessageList({
  messages,
  viewerRole,
  loading = false,
  emptyLabel = "No messages yet.",
}: ChatMessageListProps) {
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  if (loading) {
    return (
      <div className="flex flex-1 items-center justify-center p-8 text-[#a3a3a3]">
        <span
          className="material-symbols-outlined mr-2 animate-spin select-none text-[20px] text-[#facc15]"
          aria-hidden="true"
        >
          progress_activity
        </span>
        <span className="text-sm font-light italic text-[#a3a3a3]">
          Loading conversation…
        </span>
      </div>
    );
  }

  if (messages.length === 0) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-2 p-8 text-center">
        <span
          className="material-symbols-outlined select-none text-[32px] text-[#a3a3a3]/50"
          aria-hidden="true"
        >
          chat
        </span>
        <p className="text-sm font-light italic text-[#a3a3a3]">{emptyLabel}</p>
      </div>
    );
  }

  return (
    <div className="atc-scroll flex-1 space-y-4 overflow-y-auto px-4 py-5 sm:px-6">
      {messages.map((message) => {
        const isOutgoing = message.sender_role === viewerRole;
        const isStudent = message.sender_role === "student";

        return (
          <div
            key={message.id}
            className={`flex flex-col ${isOutgoing ? "items-end" : "items-start"}`}
          >
            <div className="mb-1 flex items-center gap-2 px-1">
              <span className="font-mono text-[11px] font-medium uppercase tracking-wider text-[#a3a3a3]">
                {isOutgoing
                  ? "You"
                  : isStudent
                    ? message.sender_name
                    : `${message.sender_name} · ATC`}
              </span>
              <span className="font-mono text-[10px] font-light text-[#a3a3a3]">
                {formatTime(message.created_at)}
              </span>
            </div>

            <div
              className={`max-w-[85%] whitespace-pre-wrap break-words rounded-xl px-4 py-2.5 text-sm font-normal leading-relaxed sm:max-w-[75%] ${
                isStudent
                  ? viewerRole === "student"
                    ? "rounded-br-sm bg-[#facc15] text-[#0a0a0a]"
                    : "rounded-bl-sm border border-[#262626] bg-[#1f1f1f] text-white"
                  : viewerRole === "volunteer"
                    ? "rounded-br-sm bg-[#facc15] text-[#0a0a0a]"
                    : "rounded-bl-sm border border-[#262626] bg-[#1f1f1f] text-white"
              }`}
            >
              {message.content}
            </div>
          </div>
        );
      })}
      <div ref={bottomRef} />
    </div>
  );
}
