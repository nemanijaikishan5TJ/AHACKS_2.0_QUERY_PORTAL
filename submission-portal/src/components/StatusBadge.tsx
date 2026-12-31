import type { TicketStatus } from "@/lib/types";

interface StatusBadgeProps {
  status: TicketStatus;
  compact?: boolean;
}

const STATUS_META: Record<
  TicketStatus,
  { label: string; className: string; dotClass: string }
> = {
  open: {
    label: "Open",
    className: "border-[#facc15] bg-[#facc15] text-[#0a0a0a]",
    dotClass: "bg-[#0a0a0a]",
  },
  "in-progress": {
    label: "In Progress",
    className: "border-white bg-white text-[#0a0a0a]",
    dotClass: "bg-[#0a0a0a]",
  },
  resolved: {
    label: "Resolved",
    className: "border-[#262626] bg-[#1f1f1f] text-[#a3a3a3]",
    dotClass: "bg-[#a3a3a3]",
  },
};

export function StatusBadge({ status, compact = false }: StatusBadgeProps) {
  const meta = STATUS_META[status];

  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-sm border font-mono font-semibold uppercase tracking-wider ${
        compact ? "px-1.5 py-0.5 text-[10px]" : "px-2 py-0.5 text-[11px]"
      } ${meta.className}`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${meta.dotClass} ${
          status === "open" ? "animate-pulse" : ""
        }`}
      />
      {meta.label}
    </span>
  );
}
