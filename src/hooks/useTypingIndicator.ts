import { useCallback, useRef, useEffect, useState } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";

// "Is typing…" travels as short-lived broadcast messages on a per-conversation channel. Nothing is written to
// the database (the old typing_indicators rows cost a write, a delete and a change-feed event per keystroke burst).
const TYPING_MS = 3000;
type TypingEvent = { user_id: string; user_name: string; typing: boolean };
type Shared = { channel: RealtimeChannel; users: number; listeners: Set<(e: TypingEvent) => void> };
const shared = new Map<string, Shared>();

function join(conversationId: string, listener?: (e: TypingEvent) => void): () => void {
  let entry = shared.get(conversationId);
  if (!entry) {
    const listeners = new Set<(e: TypingEvent) => void>();
    const channel = supabase
      .channel(`typing-${conversationId}`, { config: { broadcast: { self: false } } })
      .on("broadcast", { event: "typing" }, ({ payload }) => { listeners.forEach((fn) => fn(payload as TypingEvent)); })
      .subscribe();
    entry = { channel, users: 0, listeners };
    shared.set(conversationId, entry);
  }
  entry.users += 1;
  if (listener) entry.listeners.add(listener);
  const joined = entry;
  return () => {
    if (listener) joined.listeners.delete(listener);
    joined.users -= 1;
    if (joined.users <= 0) { shared.delete(conversationId); void supabase.removeChannel(joined.channel); }
  };
}

function send(conversationId: string, event: TypingEvent) {
  void shared.get(conversationId)?.channel.send({ type: "broadcast", event: "typing", payload: event });
}

export function useTypingIndicator(conversationId: string | null) {
  const { user } = useAuth();
  const timeoutRef = useRef<ReturnType<typeof setTimeout>>();
  const nameRef = useRef<string | null>(null);
  const lastSentRef = useRef(0);

  useEffect(() => {
    if (!conversationId || !user) return;
    const leave = join(conversationId);
    return () => {
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
      send(conversationId, { user_id: user.id, user_name: nameRef.current ?? "User", typing: false });
      leave();
    };
  }, [conversationId, user]);

  const setTyping = useCallback(async () => {
    if (!conversationId || !user) return;
    if (nameRef.current === null) {
      nameRef.current = "User";
      const { data: profile } = await supabase.from("profiles").select("first_name, last_name").eq("id", user.id).maybeSingle();
      nameRef.current = `${profile?.first_name || ""} ${profile?.last_name || ""}`.trim() || "User";
    }
    // One message per second at most while the person keeps typing.
    if (Date.now() - lastSentRef.current > 1000) {
      lastSentRef.current = Date.now();
      send(conversationId, { user_id: user.id, user_name: nameRef.current, typing: true });
    }
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
    timeoutRef.current = setTimeout(() => {
      lastSentRef.current = 0;
      send(conversationId, { user_id: user.id, user_name: nameRef.current ?? "User", typing: false });
    }, TYPING_MS);
  }, [conversationId, user]);

  const clearTyping = useCallback(async () => {
    if (!conversationId || !user) return;
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
    lastSentRef.current = 0;
    send(conversationId, { user_id: user.id, user_name: nameRef.current ?? "User", typing: false });
  }, [conversationId, user]);

  return { setTyping, clearTyping };
}

export function useTypingSubscription(conversationId: string | null) {
  const { user } = useAuth();
  const [typingUsers, setTypingUsers] = useState<string[]>([]);

  useEffect(() => {
    setTypingUsers([]);
    if (!conversationId) return;
    const active = new Map<string, { name: string; timer: ReturnType<typeof setTimeout> }>();
    const publish = () => setTypingUsers([...active.values()].map((v) => v.name));
    const leave = join(conversationId, (e) => {
      if (!e?.user_id || e.user_id === user?.id) return;
      const old = active.get(e.user_id);
      if (old) clearTimeout(old.timer);
      active.delete(e.user_id);
      // A missed "stopped" message must not leave the name up: every entry expires on its own.
      if (e.typing) active.set(e.user_id, { name: e.user_name || "User", timer: setTimeout(() => { active.delete(e.user_id); publish(); }, TYPING_MS + 1500) });
      publish();
    });
    return () => { active.forEach((v) => clearTimeout(v.timer)); leave(); };
  }, [conversationId, user?.id]);

  return typingUsers;
}
