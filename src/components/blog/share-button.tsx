"use client";

import { Share2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

export function ShareButton({ title }: { title: string }) {
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      onClick={async () => {
        const url = window.location.href;
        try {
          if (navigator.share) await navigator.share({ title, url });
          else {
            await navigator.clipboard.writeText(url);
            toast.success("Link copied");
          }
        } catch (error) {
          if ((error as Error).name !== "AbortError") toast.error("Could not share. Copy the address from the browser bar.");
        }
      }}
    >
      <Share2 className="size-4" aria-hidden />
      Share
    </Button>
  );
}
