"use client";

import Link from "next/link";
import { BndrLogo } from "@/components/bndr/bndr-logo";
import { ThemeToggle } from "@/components/bndr/theme-toggle";
import { PublicShell } from "@/components/shared/public-shell";
import { BrandName } from "@/components/shared/brand-name";
import { Button } from "@/components/ui/button";
import { LEGAL_LINKS, openPanel } from "@/lib/panels";

/** Header and footer for the server-rendered reading pages (blog, all listings). */
export function ReadingFrame({ children }: { children: React.ReactNode }) {
  return (
    <PublicShell>
      <div className="flex min-h-screen flex-col">
        <header className="sticky top-0 z-40 w-full bg-background/80 backdrop-blur-xl print:hidden">
          <div className="container mx-auto flex h-16 max-w-5xl items-center justify-between gap-2 px-4 sm:px-6">
            <Link href="/" className="inline-flex min-w-0 items-center gap-2 rounded-md" aria-label="BNDR ResourceCite™ home">
              <BndrLogo size={40} />
              <BrandName name="ResourceCite" className="hidden text-base font-semibold tracking-tight sm:inline" />
            </Link>
            <nav aria-label="Site" className="flex items-center gap-1">
              <Button asChild variant="ghost" size="sm"><Link href="/resources">Listings</Link></Button>
              <Button asChild variant="ghost" size="sm"><Link href="/blog">Blog</Link></Button>
              <Button asChild variant="ghost" size="sm"><Link href="/qr-resets"><BrandName name="QR Resets" /></Link></Button>
              <ThemeToggle />
            </nav>
          </div>
        </header>
        <main id="main-content" tabIndex={-1} className="container mx-auto w-full max-w-3xl flex-1 px-4 py-10 sm:px-6">
          {children}
        </main>
        <footer className="bg-card/30 print:hidden">
          <nav aria-label="Help and legal" className="container mx-auto flex max-w-5xl flex-wrap gap-x-4 gap-y-2 px-4 py-8 text-xs sm:px-6">
            {([["tour", "Walkthrough"], ["settings", "Settings"], ...LEGAL_LINKS] as const).map(([panel, label]) => (
              <button key={panel} type="button" onClick={() => openPanel(panel)} className="min-h-6 text-muted-foreground hover:text-primary">
                {label}
              </button>
            ))}
          </nav>
        </footer>
      </div>
    </PublicShell>
  );
}
