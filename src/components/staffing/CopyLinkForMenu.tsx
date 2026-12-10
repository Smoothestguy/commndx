import { Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { copyLink } from "@/components/links/LinkList";
import { buildApplyShareUrl, buildApplyUrl, JOB_BOARD_SOURCES } from "@/lib/applyLinks";

/** Tagged apply links for job boards, so each application records where it came from. */
export function CopyLinkForMenu({ token, className }: { token: string; className?: string }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button size="sm" variant="outline" className={className}>
          <Share2 className="h-4 w-4 mr-1" />
          Copy link for…
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Paste this link in your post</DropdownMenuLabel>
        {JOB_BOARD_SOURCES.map((s) => (
          <DropdownMenuItem
            key={s.src}
            className="min-h-10"
            // Facebook shows a job preview card from the share link; other boards get the plain link.
            onSelect={() => void copyLink(s.src === "facebook" ? buildApplyShareUrl(token, s.src) : buildApplyUrl(token, s.src), `${s.label} link copied`)}
          >
            {s.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
