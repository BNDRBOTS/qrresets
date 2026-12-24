"use client";

import { Info, BookOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { BrandName } from "@/components/shared/brand-name";
import { useSiteStore } from "@/lib/use-site";

/** The plain status of QR Resets, shown before anything else on the page. */
export function QrNotice() {
  const setSite = useSiteStore((s) => s.setSite);
  return (
    <aside
      aria-labelledby="qr-notice-title"
      data-testid="qr-notice"
      className="bndr-card bndr-rise relative z-10 mb-10 w-full max-w-2xl rounded-2xl p-5 text-left sm:p-6"
    >
      <h2 id="qr-notice-title" className="flex items-center gap-2 text-base font-semibold text-foreground">
        <Info className="size-4 shrink-0 text-primary" aria-hidden />
        An honest note before you read on
      </h2>
      <div className="mt-3 space-y-3 text-sm leading-relaxed text-foreground">
        <p>
          This is the very first version of <BrandName name="QR Resets" />. The figures and details here do not show the full
          picture yet and some may not line up. We are still mapping it, and we are looking for help getting started.
        </p>
        <p className="font-semibold">
          It is not operating. None of the plans described here can be requested, funded or delivered yet, and no button on this
          page sends your information to anyone. We cannot offer help at this time.
        </p>
        <p>
          If you need help now, <BrandName name="ResourceCite" /> lists organizations you can contact today. In an emergency call{" "}
          <a className="font-semibold text-primary underline underline-offset-2" href="tel:911">911</a>; in a crisis call or text{" "}
          <a className="font-semibold text-primary underline underline-offset-2" href="tel:988">988</a>.
        </p>
      </div>
      <Button
        type="button"
        variant="outline"
        className="mt-4 w-full gap-2 sm:w-auto"
        onClick={() => {
          setSite("bndr");
          window.scrollTo({ top: 0 });
        }}
      >
        <BookOpen className="size-4" aria-hidden />
        Go to <BrandName name="ResourceCite" />
      </Button>
    </aside>
  );
}
