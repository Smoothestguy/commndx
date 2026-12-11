import { useState } from "react";
import { cn } from "@/lib/utils";

const initialsOf = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? "").join("") || "?";

/** Small round photo with the person's initials underneath; the image is fetched only when the card nears the screen. */
export function ApplicantAvatar({ name, url, className }: { name: string; url?: string | null; className?: string }) {
  const [failed, setFailed] = useState<string | null>(null);
  return (
    <span aria-hidden className={cn("relative flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-muted text-xs font-semibold text-muted-foreground", className)} data-testid="applicant-avatar">
      {initialsOf(name)}
      {url && failed !== url && <img src={url} alt="" loading="lazy" decoding="async" width={40} height={40} onError={() => setFailed(url)} className="absolute inset-0 h-full w-full object-cover" />}
    </span>
  );
}
