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
