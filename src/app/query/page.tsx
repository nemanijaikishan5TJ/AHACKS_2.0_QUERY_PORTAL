import type { Metadata } from "next";
import { StudentPortal } from "@/components/StudentPortal";

export const metadata: Metadata = {
  title: "Ask a Question | AHACKS 2.0 Query Portal",
  description:
    "Submit your AHACKS 2.0 hackathon question and chat live with ATC Club volunteers.",
};

export default function QueryPage() {
  return <StudentPortal />;
}
