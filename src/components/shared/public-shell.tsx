"use client";

import { LinkStatusProvider } from "@/components/bndr/use-link-status";
import { Experience } from "./experience";
import { SkipToMain } from "./skip-to-main";

export function PublicShell({ children }: { children: React.ReactNode }) {
  return (
    <LinkStatusProvider>
      <SkipToMain />
      {children}
      <Experience />
    </LinkStatusProvider>
  );
}
