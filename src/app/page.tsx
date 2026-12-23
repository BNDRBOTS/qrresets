import type { Metadata } from "next";
import { PublicShell } from "@/components/shared/public-shell";
import { SiteRouter } from "@/components/shared/site-router";

export const metadata: Metadata = { alternates: { canonical: "/" } };

export default function Page() {
  return (
    <PublicShell>
      <SiteRouter />
    </PublicShell>
  );
}
