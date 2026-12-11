import { Link } from "react-router-dom";
import { answerPieces, type AssistantLink } from "@/lib/assistant";

/** An assistant answer drawn from plain pieces (never raw HTML), with its record links as buttons underneath. */
export function AssistantAnswer({ content, links, linkable = true, onNavigate }: { content: string; links?: AssistantLink[]; linkable?: boolean; onNavigate?: () => void }) {
  return (
    <div className="min-w-0 break-words text-sm leading-relaxed">
      {answerPieces(content).map((p, i) => p.kind === "break" ? <br key={i} /> : p.kind === "bold" ? <strong key={i}>{p.text}</strong>
        : p.kind === "link" && linkable ? <Link key={i} to={p.path!} onClick={onNavigate} className="font-medium text-primary underline underline-offset-2">{p.text}</Link>
        : <span key={i}>{p.text}</span>)}
      {linkable && !!links?.length && (
        <div className="mt-2 flex flex-wrap gap-2 border-t border-border/40 pt-2">
          {links.map((l) => <Link key={l.path} to={l.path} onClick={onNavigate} className="inline-flex min-h-8 max-w-full items-center rounded-md bg-background px-2.5 text-xs font-medium text-foreground shadow-sm ring-1 ring-border hover:bg-accent" data-testid="assistant-link"><span className="truncate">Open {l.label.startsWith("/") ? "page" : l.label}</span></Link>)}
        </div>
      )}
    </div>
  );
}
