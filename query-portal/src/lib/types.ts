export const TICKET_CATEGORIES = [
  "Registration",
  "Problem Statements",
  "Payment",
  "Venue",
  "General",
] as const;

export type TicketCategory = (typeof TICKET_CATEGORIES)[number];

export type TicketStatus = "open" | "in-progress" | "resolved";

export type SenderRole = "student" | "volunteer";

export interface Ticket {
  id: string;
  student_name: string;
  student_email: string;
  category: TicketCategory;
  status: TicketStatus;
  created_at: string;
  updated_at: string;
}

export interface Message {
  id: string;
  ticket_id: string;
  sender_role: SenderRole;
  sender_name: string;
  content: string;
  created_at: string;
}

export const STORAGE_TICKET_ID_KEY = "ahacks2_ticket_id";

export const SUBMISSION_TRACKS = [
  "AI/ML",
  "Web & App",
  "Cybersecurity",
  "Open Innovation",
] as const;

export type SubmissionTrack = (typeof SUBMISSION_TRACKS)[number];

export type SubmissionStatus = "submitted" | "under-review" | "shortlisted";

export interface Submission {
  id: string;
  team_name: string;
  team_leader_name: string;
  team_leader_email: string;
  track: SubmissionTrack;
  project_title: string;
  tagline: string;
  description: string;
  github_url: string;
  demo_video_url: string;
  live_demo_url: string | null;
  ppt_url: string;
  status: SubmissionStatus;
  score: number | null;
  judge_notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface SubmissionReceipt {
  id: string;
  team_name: string;
  project_title: string;
  created_at: string;
}
