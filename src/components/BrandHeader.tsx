"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";

interface BrandHeaderProps {
  rightSlot?: React.ReactNode;
}

export function BrandHeader({ rightSlot }: BrandHeaderProps) {
  const pathname = usePathname();

  return (
    <header className="sticky top-0 z-30 border-b border-[#262626] bg-[#0a0a0a]/95 backdrop-blur-sm">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
        <Link
          href="/"
          className="group flex items-center gap-3 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#facc15] focus-visible:ring-offset-2 focus-visible:ring-offset-[#0a0a0a]"
        >
          <span className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-[#262626] bg-white p-0.5 transition-all duration-150 group-hover:scale-105 group-hover:border-[#facc15] sm:h-10 sm:w-10">
            <Image
              src="/atc-logo.png"
              alt="ATC Club logo"
              width={40}
              height={40}
              priority
              className="h-full w-full object-contain"
            />
          </span>
          <div className="flex flex-col leading-tight">
            <span className="font-display text-base font-bold tracking-tight text-white">
              AHACKS <span className="text-[#facc15]">2.0</span>
            </span>
            <span className="font-mono text-[10px] font-light uppercase tracking-[0.18em] text-[#a3a3a3]">
              ATC Club Helpdesk
            </span>
          </div>
        </Link>

        <nav className="hidden items-center gap-1 sm:flex" aria-label="Primary">
          <Link
            href="/query"
            className={`inline-flex items-center gap-2 rounded-md border px-3 py-1.5 text-sm font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#facc15] ${
              pathname === "/query"
                ? "border-[#facc15] bg-[#facc15] text-[#0a0a0a]"
                : "border-transparent text-[#a3a3a3] hover:border-[#262626] hover:bg-[#141414] hover:text-white"
            }`}
          >
            <span
              className="material-symbols-outlined select-none text-[18px]"
              aria-hidden="true"
            >
              chat
            </span>
            Student Query
          </Link>
          <Link
            href="/volunteer"
            className={`inline-flex items-center gap-2 rounded-md border px-3 py-1.5 text-sm font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#facc15] ${
              pathname === "/volunteer"
                ? "border-[#facc15] bg-[#facc15] text-[#0a0a0a]"
                : "border-transparent text-[#a3a3a3] hover:border-[#262626] hover:bg-[#141414] hover:text-white"
            }`}
          >
            <span
              className="material-symbols-outlined select-none text-[18px]"
              aria-hidden="true"
            >
              support_agent
            </span>
            Volunteer Desk
          </Link>
        </nav>

        <div className="flex items-center gap-2">
          {rightSlot ?? (
            <Link
              href={pathname === "/query" ? "/volunteer" : "/query"}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#262626] bg-[#141414] px-3 py-1.5 text-xs font-medium text-white transition-colors hover:border-[#facc15] hover:text-[#facc15] sm:hidden"
            >
              {pathname === "/query" ? "Volunteers" : "Ask Query"}
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
