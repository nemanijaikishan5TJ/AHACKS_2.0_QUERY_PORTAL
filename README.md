# AHACKS 2.0 Query Portal — ATC Club

Real-time hackathon helpdesk built with **Next.js (App Router)**, **Tailwind CSS**, **Lucide Icons**, and **Supabase Realtime**.

## Routes

- `/` — Portal landing hub
- `/query` — Student query form & live chat (no login required, persists `ticket_id` in `localStorage`)
- `/volunteer` — Protected ATC Volunteer dashboard (Supabase Auth email/password, live two-column ticket queue & chat)

## Quick Setup

1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.local.example` to `.env.local` and fill in your Supabase keys:
   ```env
   NEXT_PUBLIC_SUPABASE_URL=https://your-project-ref.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=your-supabase-anon-key
   ```
3. Run [`supabase/schema.sql`](supabase/schema.sql) in the **Supabase Dashboard → SQL Editor**.
4. In **Supabase Dashboard → Authentication**:
   - Disable public email sign-ups (**Providers → Email → Allow new users to sign up**).
   - Add volunteer accounts under **Users → Add user**.
5. Start the dev server:
   ```bash
   npm run dev
   ```

## Color Palette (Official ATC Club)

- Deep Black background: `#0a0a0a`
- Elevated Card surface: `#141414`
- Elevated Chat bubble: `#1f1f1f`
- Subtle Borders: `#262626`
- Primary Accent Yellow: `#facc15` (with `#0a0a0a` dark text)
- Primary Text: `#ffffff`
- Secondary Text: `#a3a3a3`
