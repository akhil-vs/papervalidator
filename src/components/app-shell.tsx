"use client";

import React from "react";
import { usePathname } from "next/navigation";

export function AppShell({ children }: { children: React.ReactNode }) {
  const path = usePathname() || "/";
  const student = path.startsWith("/s/");
  const onSetup = path === "/";
  const onDesk = path.startsWith("/desk");

  return (
    <>
      <a className="skip" href="#main">
        Skip to content
      </a>
      <header className="topbar">
        <a className="brand" href="/">
          <svg className="brand-mark" viewBox="0 0 32 32" aria-hidden="true">
            <rect width="32" height="32" rx="8" fill="#1b2432" />
            <rect x="9" y="7" width="14" height="18" rx="2" fill="#ffffff" />
            <path d="M12 12h8M12 16h8M12 20h5" stroke="#1b2432" strokeWidth="1.6" strokeLinecap="round" />
          </svg>
          Paper Validator
        </a>
        {student ? (
          <p className="topbar-note">Student upload</p>
        ) : (
          <nav className="topnav" aria-label="Primary">
            <a href="/" aria-current={onSetup ? "page" : undefined}>
              Set up
            </a>
            <a href="/desk" aria-current={onDesk ? "page" : undefined}>
              Marking desk
            </a>
          </nav>
        )}
      </header>
      <main id="main">{children}</main>
    </>
  );
}
