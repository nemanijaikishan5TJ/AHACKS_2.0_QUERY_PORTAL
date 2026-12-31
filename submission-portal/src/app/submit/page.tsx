import type { Metadata } from "next";
import { SubmissionPortal } from "@/components/SubmissionPortal";

export const metadata: Metadata = {
  title: "Submit Project | AHACKS 2.0 Submissions",
  description:
    "Submit your team's AHACKS 2.0 hackathon project links for ATC Club judging.",
};

export default function SubmitPage() {
  return <SubmissionPortal />;
}
