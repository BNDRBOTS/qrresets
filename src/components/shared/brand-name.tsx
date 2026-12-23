import { cn } from "@/lib/utils";

/** "ResourceCite™" / "QR Resets™": one treatment of the name and its TM everywhere. */
export function BrandName({ name, className }: { name: "ResourceCite" | "QR Resets"; className?: string }) {
  return (
    <span className={cn("bndr-brand whitespace-nowrap", className)}>
      {name}
      <span className="bndr-tm">™</span>
    </span>
  );
}
