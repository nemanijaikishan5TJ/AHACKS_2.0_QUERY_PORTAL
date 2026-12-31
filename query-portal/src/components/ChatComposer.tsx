"use client";

import { useState, type FormEvent, type KeyboardEvent } from "react";

interface ChatComposerProps {
  placeholder?: string;
  disabled?: boolean;
  disabledReason?: string;
  onSend: (text: string) => Promise<void>;
}

export function ChatComposer({
  placeholder = "Type your message…",
  disabled = false,
  disabledReason,
  onSend,
}: ChatComposerProps) {
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);

  const handleSubmit = async (e?: FormEvent) => {
    e?.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed || sending || disabled) return;

    setSending(true);
    try {
      await onSend(trimmed);
      setDraft("");
    } finally {
      setSending(false);
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void handleSubmit();
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="border-t border-[#262626] bg-[#141414] p-3 sm:p-4"
    >
      {disabledReason && (
        <p className="mb-2 font-mono text-[11px] font-light italic uppercase tracking-wider text-[#a3a3a3]">
          {disabledReason}
        </p>
      )}
      <div className="flex items-end gap-2.5">
        <textarea
          rows={1}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={handleKeyDown}
          disabled={disabled || sending}
          placeholder={placeholder}
          aria-label="Message input"
          className="max-h-32 min-h-[44px] flex-1 resize-none rounded-lg border border-[#262626] bg-[#0a0a0a] px-3.5 py-2.5 text-sm font-normal text-white placeholder-[#a3a3a3] transition-colors focus:border-[#facc15] focus:outline-none focus:ring-2 focus:ring-[#facc15]/30 disabled:cursor-not-allowed disabled:opacity-50"
        />
        <button
          type="submit"
          disabled={disabled || sending || draft.trim().length === 0}
          className="inline-flex h-[44px] shrink-0 items-center justify-center gap-2 rounded-lg bg-[#facc15] px-4 text-sm font-bold tracking-tight text-[#0a0a0a] transition-colors hover:bg-[#eab308] focus:outline-none focus:ring-2 focus:ring-[#facc15] focus:ring-offset-2 focus:ring-offset-[#141414] disabled:cursor-not-allowed disabled:opacity-40"
        >
          {sending ? (
            <span
              className="material-symbols-outlined animate-spin select-none text-[18px]"
              aria-hidden="true"
            >
              progress_activity
            </span>
          ) : (
            <span
              className="material-symbols-outlined select-none text-[18px]"
              aria-hidden="true"
            >
              send
            </span>
          )}
          <span className="hidden sm:inline">Send</span>
        </button>
      </div>
      <p className="mt-1.5 hidden text-[11px] font-light text-[#a3a3a3] sm:block">
        Press <kbd className="rounded border border-[#262626] bg-[#0a0a0a] px-1 font-mono text-[10px] text-white">Enter</kbd> to send ·{" "}
        <kbd className="rounded border border-[#262626] bg-[#0a0a0a] px-1 font-mono text-[10px] text-white">Shift + Enter</kbd> for new line
      </p>
    </form>
  );
}
