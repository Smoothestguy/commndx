import { Copy, MessageSquare, UserPlus } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { copyLink } from "@/components/links/LinkList";
import { withSource } from "@/lib/applySource";

/** Worker's personal referral link: opens the list of open jobs and keeps their code through the application. */
export function ReferFriendCard({ referralCode }: { referralCode?: string | null }) {
  if (!referralCode) return null;
  const link = withSource(`${window.location.origin}/work`, null, referralCode);
  const text = `Fairfield Response Group is hiring. Apply here: ${link}`;
  return (
    <Card data-testid="refer-friend">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-lg"><UserPlus className="h-5 w-5" />Refer a friend</CardTitle>
        <CardDescription>Share your link. When a friend applies with it, we know you sent them.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="break-all rounded-md border bg-muted/40 p-3 font-mono text-sm">{link}</p>
        <div className="flex flex-wrap gap-2">
          <Button className="h-11 flex-1" onClick={() => void copyLink(link, "Your link is copied")}><Copy className="mr-2 h-4 w-4" />Copy link</Button>
          <Button variant="outline" className="h-11 flex-1" asChild>
            <a href={`sms:?&body=${encodeURIComponent(text)}`}><MessageSquare className="mr-2 h-4 w-4" />Text it</a>
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
