import type { Metadata } from "next";
import { VolunteerDashboard } from "@/components/VolunteerDashboard";

export const metadata: Metadata = {
  title: "Volunteer Dashboard | AHACKS 2.0 Query Portal",
  description:
    "ATC Club volunteer desk for managing and resolving live AHACKS 2.0 student queries.",
};

export default function VolunteerPage() {
  return <VolunteerDashboard />;
}
