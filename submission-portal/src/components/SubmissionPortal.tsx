"use client";

import { useState, type FormEvent } from "react";
import { BrandHeader } from "@/components/BrandHeader";
import { SubmissionStatusBadge } from "@/components/SubmissionStatusBadge";
import { SupabaseSetupNotice } from "@/components/SupabaseSetupNotice";
import {
  getSupabaseClient,
  isSupabaseConfigured,
  logAndExtractSupabaseError,
} from "@/lib/supabase";
import {
  SUBMISSION_TRACKS,
  type SubmissionReceipt,
  type SubmissionTrack,
} from "@/lib/types";

const MAX_TAGLINE_LENGTH = 120;
const QUERY_PORTAL_URL = "https://query.ahacks.live";

type FieldErrors = Partial<
  Record<
    | "team_name"
    | "team_leader_name"
    | "team_leader_email"
    | "track"
    | "project_title"
    | "tagline"
    | "description"
    | "github_url"
    | "demo_video_url"
    | "live_demo_url"
    | "ppt_url",
    string
  >
>;

function normalizeHttpUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  if (/\s/.test(trimmed)) return null;

  // Reject explicit non-http(s) schemes (e.g. javascript:, ftp:, mailto:, data:)
  if (/^[a-z][a-z0-9+.-]*:/i.test(trimmed) && !/^https?:\/\//i.test(trimmed)) {
    return null;
  }

  const candidate = /^https?:\/\//i.test(trimmed)
    ? trimmed.replace(/^https?:\/\//i, (match) => match.toLowerCase())
    : `https://${trimmed}`;

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    const hostname = parsed.hostname;
    const isValidHost =
      hostname === "localhost" ||
      /^(\d{1,3}\.){3}\d{1,3}$/.test(hostname) ||
      (/^([a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/i.test(hostname) &&
        !hostname.includes(".."));
    if (!isValidHost) return null;
    return candidate;
  } catch {
    return null;
  }
}

function isValidEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function formatReceiptTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString([], {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export function SubmissionPortal() {
  const [teamName, setTeamName] = useState("");
  const [leaderName, setLeaderName] = useState("");
  const [leaderEmail, setLeaderEmail] = useState("");
  const [track, setTrack] = useState<SubmissionTrack>("AI/ML");

  const [projectTitle, setProjectTitle] = useState("");
  const [tagline, setTagline] = useState("");
  const [description, setDescription] = useState("");

  const [githubUrl, setGithubUrl] = useState("");
  const [demoVideoUrl, setDemoVideoUrl] = useState("");
  const [liveDemoUrl, setLiveDemoUrl] = useState("");
  const [pptUrl, setPptUrl] = useState("");

  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [receipt, setReceipt] = useState<SubmissionReceipt | null>(null);
  const [copiedId, setCopiedId] = useState(false);

  const validate = (): {
    errors: FieldErrors;
    normalizedUrls: {
      github_url: string;
      demo_video_url: string;
      live_demo_url: string;
      ppt_url: string;
    };
  } => {
    const errors: FieldErrors = {};

    if (!teamName.trim()) errors.team_name = "Team name is required.";
    if (!leaderName.trim())
      errors.team_leader_name = "Team leader name is required.";
    if (!leaderEmail.trim()) {
      errors.team_leader_email = "Team leader email is required.";
    } else if (!isValidEmail(leaderEmail.trim())) {
      errors.team_leader_email = "Enter a valid email address.";
    }

    if (!SUBMISSION_TRACKS.includes(track)) {
      errors.track = "Select a valid hackathon track.";
    }

    if (!projectTitle.trim())
      errors.project_title = "Project title is required.";

    if (!tagline.trim()) {
      errors.tagline = "Tagline is required.";
    } else if (tagline.trim().length > MAX_TAGLINE_LENGTH) {
      errors.tagline = `Tagline must be ${MAX_TAGLINE_LENGTH} characters or fewer.`;
    }

    if (!description.trim()) {
      errors.description =
        "Describe your problem, solution, and tech stack.";
    }

    const normalizedGithub = normalizeHttpUrl(githubUrl);
    if (!githubUrl.trim()) {
      errors.github_url = "GitHub repository URL is required.";
    } else if (!normalizedGithub) {
      errors.github_url =
        "Enter a valid link (e.g. github.com/team/repo or https://...).";
    }

    const normalizedDemoVideo = normalizeHttpUrl(demoVideoUrl);
    if (!demoVideoUrl.trim()) {
      errors.demo_video_url = "Demo video URL is required.";
    } else if (!normalizedDemoVideo) {
      errors.demo_video_url =
        "Enter a valid link (e.g. youtu.be/... or https://...).";
    }

    const normalizedLiveDemo = normalizeHttpUrl(liveDemoUrl);
    if (liveDemoUrl.trim() && !normalizedLiveDemo) {
      errors.live_demo_url =
        "Enter a valid link (e.g. your-app.vercel.app or https://...).";
    }

    const normalizedPpt = normalizeHttpUrl(pptUrl);
    if (!pptUrl.trim()) {
      errors.ppt_url = "Pitch deck URL is required.";
    } else if (!normalizedPpt) {
      errors.ppt_url =
        "Enter a valid link (e.g. canva.com/design/... or https://...).";
    }

    return {
      errors,
      normalizedUrls: {
        github_url: normalizedGithub ?? githubUrl.trim(),
        demo_video_url: normalizedDemoVideo ?? demoVideoUrl.trim(),
        live_demo_url: normalizedLiveDemo ?? "",
        ppt_url: normalizedPpt ?? pptUrl.trim(),
      },
    };
  };

  const applyNormalizedUrlOnBlur = (
    raw: string,
    setter: (value: string) => void,
    field: "github_url" | "demo_video_url" | "live_demo_url" | "ppt_url"
  ) => {
    const normalized = normalizeHttpUrl(raw);
    if (normalized) {
      setter(normalized);
      clearFieldError(field);
    }
  };

  const clearFieldError = (field: keyof FieldErrors) => {
    setFieldErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    const { errors, normalizedUrls } = validate();
    setFieldErrors(errors);

    if (Object.keys(errors).length > 0) {
      setSubmitError("Please fix the highlighted fields before submitting.");
      return;
    }

    setGithubUrl(normalizedUrls.github_url);
    setDemoVideoUrl(normalizedUrls.demo_video_url);
    setLiveDemoUrl(normalizedUrls.live_demo_url);
    setPptUrl(normalizedUrls.ppt_url);

    setSubmitting(true);
    try {
      const supabase = getSupabaseClient();
      const payload = {
        team_name: teamName.trim(),
        team_leader_name: leaderName.trim(),
        team_leader_email: leaderEmail.trim(),
        track,
        project_title: projectTitle.trim(),
        tagline: tagline.trim(),
        description: description.trim(),
        github_url: normalizedUrls.github_url,
        demo_video_url: normalizedUrls.demo_video_url,
        live_demo_url: normalizedUrls.live_demo_url || null,
        ppt_url: normalizedUrls.ppt_url,
        status: "submitted" as const,
      };

      const { data, error } = await supabase
        .from("submissions")
        .insert(payload)
        .select("id, team_name, project_title, created_at")
        .single();

      if (error || !data) {
        throw error ?? new Error("No submission receipt returned by Supabase.");
      }

      setReceipt(data as SubmissionReceipt);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      const { formatted, code } = logAndExtractSupabaseError(
        "SubmissionPortal",
        "submissions.insert failed",
        err,
        "Failed to submit your project. Please try again."
      );
      if (code === "42501") {
        setSubmitError(
          `${formatted} — Verify GRANT INSERT / receipt SELECT and RLS policies in supabase/submissions_schema.sql.`
        );
      } else {
        setSubmitError(formatted);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyId = async () => {
    if (!receipt) return;
    try {
      await navigator.clipboard.writeText(receipt.id);
      setCopiedId(true);
      setTimeout(() => setCopiedId(false), 1800);
    } catch {
      // Clipboard API may be unavailable
    }
  };

  const handleSubmitAnother = () => {
    setReceipt(null);
    setTeamName("");
    setLeaderName("");
    setLeaderEmail("");
    setTrack("AI/ML");
    setProjectTitle("");
    setTagline("");
    setDescription("");
    setGithubUrl("");
    setDemoVideoUrl("");
    setLiveDemoUrl("");
    setPptUrl("");
    setFieldErrors({});
    setSubmitError(null);
    setCopiedId(false);
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#0a0a0a]">
      <BrandHeader mode="submissions" />

      <main className="atc-grid-bg flex flex-1 flex-col">
        {!isSupabaseConfigured ? (
          <div className="px-4">
            <SupabaseSetupNotice context="student" />
          </div>
        ) : receipt ? (
          /* ================= CONFIRMATION CARD ================= */
          <section className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center px-4 py-12 sm:px-6 sm:py-16">
            <div className="overflow-hidden rounded-xl border border-[#facc15] bg-[#141414]">
              <div className="border-b border-[#262626] bg-[#0a0a0a] px-6 py-5 sm:px-8">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="inline-flex items-center gap-2 text-[#facc15]">
                    <span
                      className="material-symbols-outlined select-none text-[24px] [font-variation-settings:'FILL'_1,'wght'_500,'GRAD'_0,'opsz'_24]"
                      aria-hidden="true"
                    >
                      check_circle
                    </span>
                    <span className="font-mono text-xs font-semibold uppercase tracking-[0.18em]">
                      Submission Received
                    </span>
                  </div>
                  <SubmissionStatusBadge status="submitted" />
                </div>
                <h1 className="mt-3 font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
                  Your project is locked in!
                </h1>
                <p className="mt-1.5 text-sm font-light italic text-[#a3a3a3]">
                  Save your Submission ID below for reference during judging.
                </p>
              </div>

              <div className="space-y-4 px-6 py-6 sm:px-8">
                <div className="rounded-lg border border-[#262626] bg-[#0a0a0a] p-4">
                  <p className="font-mono text-[10px] font-light uppercase tracking-[0.18em] text-[#a3a3a3]">
                    Submission ID
                  </p>
                  <div className="mt-1.5 flex items-center justify-between gap-3">
                    <code className="break-all font-mono text-sm font-semibold text-[#facc15]">
                      {receipt.id}
                    </code>
                    <button
                      type="button"
                      onClick={handleCopyId}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-[#262626] bg-[#141414] px-2.5 py-1.5 text-xs font-medium text-white transition-colors hover:border-[#facc15] hover:text-[#facc15]"
                    >
                      <span
                        className="material-symbols-outlined select-none text-[14px]"
                        aria-hidden="true"
                      >
                        {copiedId ? "check" : "content_copy"}
                      </span>
                      {copiedId ? "Copied" : "Copy"}
                    </button>
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-lg border border-[#262626] bg-[#0a0a0a] p-4">
                    <p className="font-mono text-[10px] font-light uppercase tracking-[0.18em] text-[#a3a3a3]">
                      Team Name
                    </p>
                    <p className="mt-1 text-sm font-semibold text-white">
                      {receipt.team_name}
                    </p>
                  </div>
                  <div className="rounded-lg border border-[#262626] bg-[#0a0a0a] p-4">
                    <p className="font-mono text-[10px] font-light uppercase tracking-[0.18em] text-[#a3a3a3]">
                      Submitted At
                    </p>
                    <p className="mt-1 text-sm font-light text-[#a3a3a3]">
                      {formatReceiptTimestamp(receipt.created_at)}
                    </p>
                  </div>
                </div>

                <div className="rounded-lg border border-[#262626] bg-[#0a0a0a] p-4">
                  <p className="font-mono text-[10px] font-light uppercase tracking-[0.18em] text-[#a3a3a3]">
                    Project Title
                  </p>
                  <p className="mt-1 text-base font-bold tracking-tight text-white">
                    {receipt.project_title}
                  </p>
                </div>

                <div className="flex flex-col gap-3 border-t border-[#262626] pt-5 sm:flex-row sm:items-center sm:justify-between">
                  <a
                    href={QUERY_PORTAL_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-2 rounded-lg border border-[#262626] bg-[#0a0a0a] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:border-[#facc15] hover:text-[#facc15]"
                  >
                    <span
                      className="material-symbols-outlined select-none text-[16px]"
                      aria-hidden="true"
                    >
                      chat
                    </span>
                    Need help? Visit Query Portal
                    <span
                      className="material-symbols-outlined select-none text-[14px]"
                      aria-hidden="true"
                    >
                      open_in_new
                    </span>
                  </a>

                  <button
                    type="button"
                    onClick={handleSubmitAnother}
                    className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#facc15] px-4 py-2.5 text-xs font-bold tracking-tight text-[#0a0a0a] transition-colors hover:bg-[#eab308]"
                  >
                    <span
                      className="material-symbols-outlined select-none text-[16px]"
                      aria-hidden="true"
                    >
                      add_circle
                    </span>
                    Submit Another Project
                  </button>
                </div>
              </div>
            </div>
          </section>
        ) : (
          /* ================= SUBMISSION FORM ================= */
          <section className="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6 sm:py-14">
            <div className="mb-8 space-y-2.5">
              <div className="inline-flex items-center gap-2 rounded-sm border border-[#262626] bg-[#141414] px-3 py-1 font-mono text-[11px] font-medium uppercase tracking-[0.18em] text-[#facc15]">
                <span className="h-2 w-2 animate-pulse rounded-full bg-[#facc15]" />
                Links-First Submission · No Large Uploads
              </div>
              <h1 className="font-display text-3xl font-bold tracking-tight text-white sm:text-4xl">
                Submit Your <span className="text-[#facc15]">AHACKS 2.0</span>{" "}
                Project
              </h1>
              <p className="text-sm font-light leading-relaxed text-[#a3a3a3]">
                Fill out all three sections with working public links to your
                repository, demo video, and pitch deck. Stuck?{" "}
                <a
                  href={QUERY_PORTAL_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-medium text-[#facc15] underline-offset-4 hover:underline"
                >
                  Ask on the Query Portal
                </a>
                .
              </p>
            </div>

            {submitError && (
              <div
                role="alert"
                className="mb-6 flex items-start gap-3 rounded-lg border border-[#facc15] bg-[#141414] px-4 py-3 text-sm text-white"
              >
                <span
                  className="material-symbols-outlined mt-0.5 shrink-0 select-none text-[18px] text-[#facc15]"
                  aria-hidden="true"
                >
                  error
                </span>
                <span className="leading-relaxed">{submitError}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} noValidate className="space-y-6">
              {/* SECTION 01: TEAM DETAILS */}
              <div className="space-y-5 rounded-xl border border-[#262626] bg-[#141414] p-5 sm:p-7">
                <div className="flex items-center gap-3 border-b border-[#262626] pb-4">
                  <span className="rounded-sm bg-[#facc15] px-2 py-0.5 font-mono text-xs font-bold tracking-tight text-[#0a0a0a]">
                    01
                  </span>
                  <div>
                    <h2 className="font-display text-lg font-bold tracking-tight text-white">
                      Team Details
                    </h2>
                    <p className="text-xs font-light text-[#a3a3a3]">
                      Primary contact details and competition track.
                    </p>
                  </div>
                </div>

                <div className="grid gap-5 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="team-name"
                      className="flex items-center gap-1.5 font-mono text-[11px] font-medium uppercase tracking-wider text-[#a3a3a3]"
                    >
                      <span
                        className="material-symbols-outlined select-none text-[15px] text-[#facc15]"
                        aria-hidden="true"
                      >
                        groups
                      </span>
                      Team Name *
                    </label>
                    <input
                      id="team-name"
                      type="text"
                      required
                      value={teamName}
                      onChange={(e) => {
                        setTeamName(e.target.value);
                        clearFieldError("team_name");
                      }}
                      placeholder="e.g. Neural Builders"
                      className="h-11 w-full rounded-lg border border-[#262626] bg-[#0a0a0a] px-3.5 text-sm font-normal text-white placeholder-[#a3a3a3]/50 transition-colors focus:border-[#facc15] focus:outline-none focus:ring-2 focus:ring-[#facc15]/30"
                    />
                    {fieldErrors.team_name && (
                      <p className="text-xs font-light text-[#facc15]">
                        {fieldErrors.team_name}
                      </p>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="track"
                      className="flex items-center gap-1.5 font-mono text-[11px] font-medium uppercase tracking-wider text-[#a3a3a3]"
                    >
                      <span
                        className="material-symbols-outlined select-none text-[15px] text-[#facc15]"
                        aria-hidden="true"
                      >
                        category
                      </span>
                      Track *
                    </label>
                    <select
                      id="track"
                      value={track}
                      onChange={(e) => {
                        setTrack(e.target.value as SubmissionTrack);
                        clearFieldError("track");
                      }}
                      className="h-11 w-full rounded-lg border border-[#262626] bg-[#0a0a0a] px-3.5 text-sm font-normal text-white transition-colors focus:border-[#facc15] focus:outline-none focus:ring-2 focus:ring-[#facc15]/30"
                    >
                      {SUBMISSION_TRACKS.map((option) => (
                        <option
                          key={option}
                          value={option}
                          className="bg-[#0a0a0a] text-white"
                        >
                          {option}
                        </option>
                      ))}
                    </select>
                    {fieldErrors.track && (
                      <p className="text-xs font-light text-[#facc15]">
                        {fieldErrors.track}
                      </p>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="team-leader-name"
                      className="flex items-center gap-1.5 font-mono text-[11px] font-medium uppercase tracking-wider text-[#a3a3a3]"
                    >
                      <span
                        className="material-symbols-outlined select-none text-[15px] text-[#facc15]"
                        aria-hidden="true"
                      >
                        person
                      </span>
                      Team Leader Name *
                    </label>
                    <input
                      id="team-leader-name"
                      type="text"
                      required
                      value={leaderName}
                      onChange={(e) => {
                        setLeaderName(e.target.value);
                        clearFieldError("team_leader_name");
                      }}
                      placeholder="Full name"
                      className="h-11 w-full rounded-lg border border-[#262626] bg-[#0a0a0a] px-3.5 text-sm font-normal text-white placeholder-[#a3a3a3]/50 transition-colors focus:border-[#facc15] focus:outline-none focus:ring-2 focus:ring-[#facc15]/30"
                    />
                    {fieldErrors.team_leader_name && (
                      <p className="text-xs font-light text-[#facc15]">
                        {fieldErrors.team_leader_name}
                      </p>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="team-leader-email"
                      className="flex items-center gap-1.5 font-mono text-[11px] font-medium uppercase tracking-wider text-[#a3a3a3]"
                    >
                      <span
                        className="material-symbols-outlined select-none text-[15px] text-[#facc15]"
                        aria-hidden="true"
                      >
                        mail
                      </span>
                      Team Leader Email *
                    </label>
                    <input
                      id="team-leader-email"
                      type="email"
                      required
                      value={leaderEmail}
                      onChange={(e) => {
                        setLeaderEmail(e.target.value);
                        clearFieldError("team_leader_email");
                      }}
                      placeholder="leader@college.edu"
                      className="h-11 w-full rounded-lg border border-[#262626] bg-[#0a0a0a] px-3.5 text-sm font-normal text-white placeholder-[#a3a3a3]/50 transition-colors focus:border-[#facc15] focus:outline-none focus:ring-2 focus:ring-[#facc15]/30"
                    />
                    {fieldErrors.team_leader_email && (
                      <p className="text-xs font-light text-[#facc15]">
                        {fieldErrors.team_leader_email}
                      </p>
                    )}
                  </div>
                </div>
              </div>

              {/* SECTION 02: PROJECT OVERVIEW */}
              <div className="space-y-5 rounded-xl border border-[#262626] bg-[#141414] p-5 sm:p-7">
                <div className="flex items-center gap-3 border-b border-[#262626] pb-4">
                  <span className="rounded-sm bg-[#facc15] px-2 py-0.5 font-mono text-xs font-bold tracking-tight text-[#0a0a0a]">
                    02
                  </span>
                  <div>
                    <h2 className="font-display text-lg font-bold tracking-tight text-white">
                      Project Overview
                    </h2>
                    <p className="text-xs font-light text-[#a3a3a3]">
                      Pitch the problem, your solution, and core tech stack.
                    </p>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="project-title"
                    className="flex items-center gap-1.5 font-mono text-[11px] font-medium uppercase tracking-wider text-[#a3a3a3]"
                  >
                    <span
                      className="material-symbols-outlined select-none text-[15px] text-[#facc15]"
                      aria-hidden="true"
                    >
                      rocket_launch
                    </span>
                    Project Title *
                  </label>
                  <input
                    id="project-title"
                    type="text"
                    required
                    value={projectTitle}
                    onChange={(e) => {
                      setProjectTitle(e.target.value);
                      clearFieldError("project_title");
                    }}
                    placeholder="e.g. SentinelGrid"
                    className="h-11 w-full rounded-lg border border-[#262626] bg-[#0a0a0a] px-3.5 text-sm font-normal text-white placeholder-[#a3a3a3]/50 transition-colors focus:border-[#facc15] focus:outline-none focus:ring-2 focus:ring-[#facc15]/30"
                  />
                  {fieldErrors.project_title && (
                    <p className="text-xs font-light text-[#facc15]">
                      {fieldErrors.project_title}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="tagline"
                      className="flex items-center gap-1.5 font-mono text-[11px] font-medium uppercase tracking-wider text-[#a3a3a3]"
                    >
                      <span
                        className="material-symbols-outlined select-none text-[15px] text-[#facc15]"
                        aria-hidden="true"
                      >
                        short_text
                      </span>
                      Tagline *
                    </label>
                    <span
                      className={`font-mono text-[11px] ${
                        tagline.length >= MAX_TAGLINE_LENGTH
                          ? "font-semibold text-[#facc15]"
                          : "font-light text-[#a3a3a3]"
                      }`}
                    >
                      {tagline.length}/{MAX_TAGLINE_LENGTH}
                    </span>
                  </div>
                  <input
                    id="tagline"
                    type="text"
                    required
                    maxLength={MAX_TAGLINE_LENGTH}
                    value={tagline}
                    onChange={(e) => {
                      setTagline(e.target.value);
                      clearFieldError("tagline");
                    }}
                    placeholder="One crisp line explaining what your project does"
                    className="h-11 w-full rounded-lg border border-[#262626] bg-[#0a0a0a] px-3.5 text-sm font-normal text-white placeholder-[#a3a3a3]/50 transition-colors focus:border-[#facc15] focus:outline-none focus:ring-2 focus:ring-[#facc15]/30"
                  />
                  {fieldErrors.tagline && (
                    <p className="text-xs font-light text-[#facc15]">
                      {fieldErrors.tagline}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="description"
                    className="flex items-center gap-1.5 font-mono text-[11px] font-medium uppercase tracking-wider text-[#a3a3a3]"
                  >
                    <span
                      className="material-symbols-outlined select-none text-[15px] text-[#facc15]"
                      aria-hidden="true"
                    >
                      description
                    </span>
                    Description (Problem, Solution, Tech Stack) *
                  </label>
                  <textarea
                    id="description"
                    required
                    rows={6}
                    value={description}
                    onChange={(e) => {
                      setDescription(e.target.value);
                      clearFieldError("description");
                    }}
                    placeholder="Problem: What are you solving?&#10;Solution: How does your build work?&#10;Tech Stack: Frameworks, APIs, models, databases used..."
                    className="w-full resize-y rounded-lg border border-[#262626] bg-[#0a0a0a] px-3.5 py-3 text-sm font-normal leading-relaxed text-white placeholder-[#a3a3a3]/50 transition-colors focus:border-[#facc15] focus:outline-none focus:ring-2 focus:ring-[#facc15]/30"
                  />
                  {fieldErrors.description && (
                    <p className="text-xs font-light text-[#facc15]">
                      {fieldErrors.description}
                    </p>
                  )}
                </div>
              </div>

              {/* SECTION 03: PROJECT LINKS */}
              <div className="space-y-5 rounded-xl border border-[#262626] bg-[#141414] p-5 sm:p-7">
                <div className="flex items-center gap-3 border-b border-[#262626] pb-4">
                  <span className="rounded-sm bg-[#facc15] px-2 py-0.5 font-mono text-xs font-bold tracking-tight text-[#0a0a0a]">
                    03
                  </span>
                  <div>
                    <h2 className="font-display text-lg font-bold tracking-tight text-white">
                      Project Links
                    </h2>
                    <p className="text-xs font-light text-[#a3a3a3]">
                      Accessible links for judges — https:// is added automatically if omitted.
                    </p>
                  </div>
                </div>

                <div className="grid gap-5 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="github-url"
                      className="flex items-center gap-1.5 font-mono text-[11px] font-medium uppercase tracking-wider text-[#a3a3a3]"
                    >
                      <span
                        className="material-symbols-outlined select-none text-[15px] text-[#facc15]"
                        aria-hidden="true"
                      >
                        code
                      </span>
                      GitHub Repository URL *
                    </label>
                    <input
                      id="github-url"
                      type="text"
                      inputMode="url"
                      required
                      value={githubUrl}
                      onChange={(e) => {
                        setGithubUrl(e.target.value);
                        clearFieldError("github_url");
                      }}
                      onBlur={(e) =>
                        applyNormalizedUrlOnBlur(
                          e.target.value,
                          setGithubUrl,
                          "github_url"
                        )
                      }
                      placeholder="https://github.com/team/project"
                      className="h-11 w-full rounded-lg border border-[#262626] bg-[#0a0a0a] px-3.5 text-sm font-normal text-white placeholder-[#a3a3a3]/50 transition-colors focus:border-[#facc15] focus:outline-none focus:ring-2 focus:ring-[#facc15]/30"
                    />
                    {fieldErrors.github_url && (
                      <p className="text-xs font-light text-[#facc15]">
                        {fieldErrors.github_url}
                      </p>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="demo-video-url"
                      className="flex items-center gap-1.5 font-mono text-[11px] font-medium uppercase tracking-wider text-[#a3a3a3]"
                    >
                      <span
                        className="material-symbols-outlined select-none text-[15px] text-[#facc15]"
                        aria-hidden="true"
                      >
                        play_circle
                      </span>
                      Demo Video URL (YouTube/Drive) *
                    </label>
                    <input
                      id="demo-video-url"
                      type="text"
                      inputMode="url"
                      required
                      value={demoVideoUrl}
                      onChange={(e) => {
                        setDemoVideoUrl(e.target.value);
                        clearFieldError("demo_video_url");
                      }}
                      onBlur={(e) =>
                        applyNormalizedUrlOnBlur(
                          e.target.value,
                          setDemoVideoUrl,
                          "demo_video_url"
                        )
                      }
                      placeholder="https://youtu.be/..."
                      className="h-11 w-full rounded-lg border border-[#262626] bg-[#0a0a0a] px-3.5 text-sm font-normal text-white placeholder-[#a3a3a3]/50 transition-colors focus:border-[#facc15] focus:outline-none focus:ring-2 focus:ring-[#facc15]/30"
                    />
                    {fieldErrors.demo_video_url && (
                      <p className="text-xs font-light text-[#facc15]">
                        {fieldErrors.demo_video_url}
                      </p>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="live-demo-url"
                      className="flex items-center gap-1.5 font-mono text-[11px] font-medium uppercase tracking-wider text-[#a3a3a3]"
                    >
                      <span
                        className="material-symbols-outlined select-none text-[15px] text-[#facc15]"
                        aria-hidden="true"
                      >
                        public
                      </span>
                      Live Demo URL (Optional)
                    </label>
                    <input
                      id="live-demo-url"
                      type="text"
                      inputMode="url"
                      value={liveDemoUrl}
                      onChange={(e) => {
                        setLiveDemoUrl(e.target.value);
                        clearFieldError("live_demo_url");
                      }}
                      onBlur={(e) =>
                        applyNormalizedUrlOnBlur(
                          e.target.value,
                          setLiveDemoUrl,
                          "live_demo_url"
                        )
                      }
                      placeholder="https://your-app.vercel.app"
                      className="h-11 w-full rounded-lg border border-[#262626] bg-[#0a0a0a] px-3.5 text-sm font-normal text-white placeholder-[#a3a3a3]/50 transition-colors focus:border-[#facc15] focus:outline-none focus:ring-2 focus:ring-[#facc15]/30"
                    />
                    {fieldErrors.live_demo_url && (
                      <p className="text-xs font-light text-[#facc15]">
                        {fieldErrors.live_demo_url}
                      </p>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="ppt-url"
                      className="flex items-center gap-1.5 font-mono text-[11px] font-medium uppercase tracking-wider text-[#a3a3a3]"
                    >
                      <span
                        className="material-symbols-outlined select-none text-[15px] text-[#facc15]"
                        aria-hidden="true"
                      >
                        slideshow
                      </span>
                      Pitch Deck URL (Drive/Canva/Figma) *
                    </label>
                    <input
                      id="ppt-url"
                      type="text"
                      inputMode="url"
                      required
                      value={pptUrl}
                      onChange={(e) => {
                        setPptUrl(e.target.value);
                        clearFieldError("ppt_url");
                      }}
                      onBlur={(e) =>
                        applyNormalizedUrlOnBlur(
                          e.target.value,
                          setPptUrl,
                          "ppt_url"
                        )
                      }
                      placeholder="https://www.canva.com/design/..."
                      className="h-11 w-full rounded-lg border border-[#262626] bg-[#0a0a0a] px-3.5 text-sm font-normal text-white placeholder-[#a3a3a3]/50 transition-colors focus:border-[#facc15] focus:outline-none focus:ring-2 focus:ring-[#facc15]/30"
                    />
                    {fieldErrors.ppt_url && (
                      <p className="text-xs font-light text-[#facc15]">
                        {fieldErrors.ppt_url}
                      </p>
                    )}
                  </div>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-[#facc15] px-6 text-sm font-bold tracking-tight text-[#0a0a0a] transition-colors hover:bg-[#eab308] focus:outline-none focus:ring-2 focus:ring-[#facc15] focus:ring-offset-2 focus:ring-offset-[#0a0a0a] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {submitting ? (
                  <>
                    <span
                      className="material-symbols-outlined animate-spin select-none text-[18px]"
                      aria-hidden="true"
                    >
                      progress_activity
                    </span>
                    Submitting project…
                  </>
                ) : (
                  <>
                    Submit Project
                    <span
                      className="material-symbols-outlined select-none text-[18px]"
                      aria-hidden="true"
                    >
                      send
                    </span>
                  </>
                )}
              </button>
            </form>
          </section>
        )}
      </main>
    </div>
  );
}
