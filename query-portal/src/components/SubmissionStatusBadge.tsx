import type { SubmissionStatus } from "@/lib/types";

interface SubmissionStatusBadgeProps {
  status: SubmissionStatus;
  compact?: boolean;
}

const STATUS_META: Record<
  SubmissionStatus,
  { label: string; className: string; dotClass: string }
> = {
  submitted: {
    label: "Submitted",
    className: "border-[#262626] bg-[#1f1f1f] text-white",
    dotClass: "bg-[#a3a3a3]",
  },
  "under-review": {
    label: "Under Review",
    className: "border-white bg-white text-[#0a0a0a]",
    dotClass: "bg-[#0a0a0a]",
  },
  shortlisted: {
    label: "Shortlisted",
    className: "border-[#facc15] bg-[#facc15] text-[#0a0a0a]",
    dotClass: "bg-[#0a0a0a]",
  },
};

export function SubmissionStatusBadge({
  status,
  compact = false,
}: SubmissionStatusBadgeProps) {
  const meta = STATUS_META[status];

  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-sm border font-mono font-semibold uppercase tracking-wider ${
        compact ? "px-1.5 py-0.5 text-[10px]" : "px-2 py-0.5 text-[11px]"
      } ${meta.className}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`} />
      {meta.label}
    </span>
  );
}
