import type { Metadata } from "next";
import { JudgeDashboard } from "@/components/JudgeDashboard";

export const metadata: Metadata = {
  title: "Judge Desk | AHACKS 2.0 Submissions",
  description:
    "Protected ATC Club organizer and judge dashboard for reviewing and scoring AHACKS 2.0 submissions.",
};

export default function JudgePage() {
  return <JudgeDashboard />;
}
