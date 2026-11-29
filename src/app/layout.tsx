import React from "react";
import type { Metadata } from "next";
import { AppShell } from "@/src/components/app-shell";
import "./globals.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: { default: "Paper Validator", template: "%s · Paper Validator" },
  description: "Collect handwritten scripts, mark a class, and download the mark list.",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
