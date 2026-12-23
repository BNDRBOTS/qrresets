"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { PublicShell } from "@/components/shared/public-shell";
import { QrSite } from "@/components/qr/qr-site";
import { useSiteStore } from "@/lib/use-site";

/** QR Resets at its own address, so it can be linked to and indexed. */
export function QrResetsView() {
  const router = useRouter();
  useEffect(() => {
    useSiteStore.getState().setSite("qr");
    return useSiteStore.subscribe((state) => {
      if (state.site === "bndr") router.push("/");
    });
  }, [router]);
  return (
    <PublicShell>
      <QrSite />
    </PublicShell>
  );
}
