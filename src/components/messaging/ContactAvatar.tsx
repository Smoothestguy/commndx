import { useEffect, useRef, useState } from "react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { useSecureUrl } from "@/hooks/useSecureUrl";

/** True once the element has come near the visible area (and stays true). */
function useSeen<T extends Element>() {
  const ref = useRef<T | null>(null);
  const [seen, setSeen] = useState(typeof IntersectionObserver === "undefined");
  useEffect(() => {
    const el = ref.current;
    if (seen || !el) return;
    const io = new IntersectionObserver((entries) => { if (entries.some((e) => e.isIntersecting)) { setSeen(true); io.disconnect(); } }, { rootMargin: "300px" });
    io.observe(el);
    return () => io.disconnect();
  }, [seen]);
  return { ref, seen };
}

/**
 * A contact's photo over their initials. Initials show at once; the photo's private link is asked only when the
 * row comes near the screen, together with every other row visible at that moment (one signing request), and is
 * remembered for 55 minutes. Looks the same as the plain avatar it replaces.
 */
export function ContactAvatar({ photo, name, initials, className, fallbackClassName }: { photo?: string | null; name?: string; initials: string; className?: string; fallbackClassName?: string }) {
  const { ref, seen } = useSeen<HTMLSpanElement>();
  const { url } = useSecureUrl("application-files", seen ? photo : null);
  const [state, setState] = useState<{ url: string | null; ok: boolean }>({ url: null, ok: false });
  const ok = state.url === url && state.ok;
  return (
    <Avatar ref={ref} className={className}>
      {/* The initials stay mounted under the photo, so nothing shifts while it loads or if it fails. */}
      <AvatarFallback className={fallbackClassName}>{initials}</AvatarFallback>
      {url && (
        <img src={url} alt={name || ""} loading="lazy" decoding="async"
          onLoad={() => setState({ url, ok: true })} onError={() => setState({ url, ok: false })}
          className={ok ? "absolute inset-0 aspect-square h-full w-full" : "absolute inset-0 aspect-square h-full w-full opacity-0"} />
      )}
    </Avatar>
  );
}
