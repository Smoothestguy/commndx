import { useInfiniteQuery, useQuery, useMutation, useQueryClient, type InfiniteData, type QueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useEffect, useMemo } from "react";
import { refreshOnly } from "@/lib/queryInvalidation";
import { markReadInList, participantLabel, totalUnread } from "@/lib/conversationRead";

export interface Conversation {
  id: string;
  participant_1_type: "user" | "personnel" | "customer" | "applicant";
  participant_1_id: string;
  participant_2_type: "user" | "personnel" | "customer" | "applicant";
  participant_2_id: string;
  last_message_at: string | null;
  last_message_preview: string | null;
  created_at: string;
  updated_at: string;
  // Joined data
  other_participant_name?: string;
  other_participant_type?: string;
  other_participant_id?: string;
  other_participant_photo_url?: string | null;
  unread_count?: number;
}


export interface ConversationMessage {
  id: string;
  conversation_id: string;
  sender_type: "user" | "personnel" | "customer" | "applicant";
  sender_id: string;
  content: string;
  message_type: "in_app" | "sms";
  read_at: string | null;
  delivered_at: string | null;
  created_at: string;
  metadata?: {
    is_blast?: boolean;
    bulk_batch_id?: string;
    project_id?: string | null;
    project_name?: string | null;
    recipient_count?: number;
    [key: string]: unknown;
  } | null;
  // Joined data
  sender_name?: string;
}

/** How many messages a thread loads at a time (newest first; older ones load when scrolling up). */
export const THREAD_PAGE = 50;
const LIST_STALE_MS = 60_000;

type ListRow = {
  id: string; participant_1_type: string; participant_1_id: string; participant_2_type: string; participant_2_id: string;
  last_message_at: string | null; last_message_preview: string | null; created_at: string; updated_at: string;
  other_type: string; other_id: string; other_name: string | null; other_photo: string | null; unread_count: number;
  owner_id: string; owner_name: string | null; is_owned_by_me: boolean;
};
export type ConversationWithOwner = Conversation & { owner_id?: string; owner_name?: string; is_owned_by_me?: boolean };


/** One request for the whole list: names, photos, last message and unread counts come back together. */
async function fetchConversationList(all: boolean): Promise<ConversationWithOwner[]> {
  const { data, error } = await (supabase as any).rpc("conversation_list_for_user", { p_all: all });
  if (error) throw error;
  return ((data ?? []) as ListRow[]).map((r) => ({
    id: r.id,
    participant_1_type: r.participant_1_type as Conversation["participant_1_type"], participant_1_id: r.participant_1_id,
    participant_2_type: r.participant_2_type as Conversation["participant_2_type"], participant_2_id: r.participant_2_id,
    last_message_at: r.last_message_at, last_message_preview: r.last_message_preview, created_at: r.created_at, updated_at: r.updated_at,
    other_participant_name: participantLabel(r.other_type, r.other_name, all),
    other_participant_type: r.other_type,
    other_participant_id: r.other_id,
    other_participant_photo_url: r.other_photo ?? null,
    unread_count: all ? 0 : r.unread_count || 0,
    ...(all ? { owner_id: r.owner_id, owner_name: participantLabel(r.participant_1_type, r.owner_name, true), is_owned_by_me: r.is_owned_by_me } : {}),
  }));
}

const myListKey = (uid: string | undefined) => ["conversations", uid] as const;
const ALL_LIST_KEY = ["conversations", "all"] as const;
const byNewest = (a: Conversation, b: Conversation) => (b.last_message_at ?? "").localeCompare(a.last_message_at ?? "") || 0;
const refresh = (qc: QueryClient, queryKey: readonly unknown[]) => refreshOnly(qc, queryKey);

// One live channel per signed-in user for the three conversation tables, shared by every screen that shows
// conversations (list, thread, unread badge). Changes are written straight into the cached list where the event
// carries everything needed; only a new conversation or a new message asks the server again, at most once per burst.
let live: { uid: string; users: number; stop: () => void } | null = null;
const queued = new Map<string, ReturnType<typeof setTimeout>>();
function soon(key: string, run: () => void, ms = 400) {
  if (queued.has(key)) return;
  queued.set(key, setTimeout(() => { queued.delete(key); run(); }, ms));
}

function startLive(uid: string, qc: QueryClient) {
  const patchLists = (id: string, patch: (c: ConversationWithOwner) => ConversationWithOwner): boolean => {
    let found = false;
    for (const key of [myListKey(uid), ALL_LIST_KEY]) {
      qc.setQueryData<ConversationWithOwner[]>(key, (list) => {
        if (!list?.some((c) => c.id === id)) return list;
        found = true;
        return list.map((c) => (c.id === id ? patch(c) : c)).sort(byNewest);
      });
    }
    return found;
  };
  const reloadLists = () => soon("lists", () => void refresh(qc, ["conversations"]));
  const channel = supabase
    .channel(`conversations-live-${uid}-${Math.random().toString(36).slice(2)}`)
    .on("postgres_changes", { event: "*", schema: "public", table: "conversations" }, (payload) => {
      const row = payload.new as { id?: string; last_message_at?: string | null; last_message_preview?: string | null; updated_at?: string } | null;
      if (payload.eventType !== "UPDATE" || !row?.id) return reloadLists();
      const known = patchLists(row.id, (c) => ({ ...c, last_message_at: row.last_message_at ?? null, last_message_preview: row.last_message_preview ?? null, updated_at: row.updated_at ?? c.updated_at }));
      if (!known) reloadLists();
    })
    .on("postgres_changes", { event: "*", schema: "public", table: "conversation_participants" }, (payload) => {
      const row = (payload.eventType === "DELETE" ? payload.old : payload.new) as { conversation_id?: string; participant_type?: string; participant_id?: string; unread_count?: number } | null;
      if (payload.eventType === "DELETE") return reloadLists();
      if (row?.participant_type !== "user" || row.participant_id !== uid || !row.conversation_id) return;
      const known = qc.getQueryData<ConversationWithOwner[]>(myListKey(uid))?.some((c) => c.id === row.conversation_id);
      if (!known) return reloadLists();
      qc.setQueryData<ConversationWithOwner[]>(myListKey(uid), (list) => list?.map((c) => (c.id === row.conversation_id ? { ...c, unread_count: row.unread_count || 0 } : c)));
    })
    .on("postgres_changes", { event: "*", schema: "public", table: "conversation_messages" }, (payload) => {
      const row = payload.new as (Partial<ConversationMessage> & { id?: string; conversation_id?: string }) | null;
      if (payload.eventType === "UPDATE" && row?.id && row.conversation_id) {
        // Read receipts, delivery and failure states: update the message in place, no reload.
        const key = ["conversation-messages", row.conversation_id];
        if (!qc.getQueryData(key)) return;
        qc.setQueryData<InfiniteData<ConversationMessage[]>>(key, (d) => d && ({ ...d, pages: d.pages.map((pg) => pg.map((m) => (m.id === row.id ? { ...m, ...row, sender_name: m.sender_name } as ConversationMessage : m))) }));
        return;
      }
      const conversationId = row?.conversation_id ?? (payload.old as { conversation_id?: string } | null)?.conversation_id;
      if (conversationId) soon(`thread:${conversationId}`, () => void refresh(qc, ["conversation-messages", conversationId]));
      else soon("threads", () => void refresh(qc, ["conversation-messages"]));
    })
    .subscribe();
  return () => { void supabase.removeChannel(channel); };
}

function useConversationLive() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const uid = user?.id;
  useEffect(() => {
    if (!uid) return;
    if (live && live.uid !== uid) { live.stop(); live = null; }
    if (!live) live = { uid, users: 0, stop: startLive(uid, qc) };
    const mine = live;
    mine.users++;
    return () => {
      mine.users--;
      // Wait a moment before closing: moving between screens unmounts one user of the channel and mounts the next.
      setTimeout(() => { if (mine.users === 0 && live === mine) { mine.stop(); live = null; } }, 2_000);
    };
  }, [uid, qc]);
}

export function useConversations() {
  const { user } = useAuth();
  useConversationLive();
  return useQuery({
    queryKey: myListKey(user?.id),
    queryFn: () => fetchConversationList(false) as Promise<Conversation[]>,
    enabled: !!user,
    staleTime: LIST_STALE_MS,
  });
}

/**
 * Admin/manager view of ALL conversations (no participant filter).
 * The server's access rules decide what comes back; only render for admin/manager.
 */
export function useAllConversations(enabled: boolean = true) {
  const { user } = useAuth();
  useConversationLive();
  return useQuery({
    queryKey: ALL_LIST_KEY,
    queryFn: () => fetchConversationList(true),
    enabled: enabled && !!user,
    staleTime: LIST_STALE_MS,
  });
}

type ThreadCursor = { at: string; id: string } | null;

/** The newest THREAD_PAGE messages of a thread, oldest first; `loadOlder` adds the page before them. */
export function useConversationMessages(conversationId: string | null) {
  useConversationLive();
  const query = useInfiniteQuery({
    queryKey: ["conversation-messages", conversationId],
    initialPageParam: null as ThreadCursor,
    queryFn: async ({ pageParam }) => {
      const { data, error } = await (supabase as any).rpc("conversation_messages_page", {
        p_conversation_id: conversationId, p_limit: THREAD_PAGE, p_before: pageParam?.at ?? null, p_before_id: pageParam?.id ?? null,
      });
      if (error) throw error;
      return (data ?? []) as ConversationMessage[]; // newest first
    },
    getNextPageParam: (last): ThreadCursor | undefined =>
      last.length < THREAD_PAGE ? undefined : { at: last[last.length - 1].created_at, id: last[last.length - 1].id },
    enabled: !!conversationId,
    staleTime: LIST_STALE_MS,
  });
  const data = useMemo(() => (query.data ? query.data.pages.flat().reverse() : undefined), [query.data]);
  return {
    data,
    isLoading: query.isLoading,
    hasOlder: !!query.hasNextPage,
    isLoadingOlder: query.isFetchingNextPage,
    loadOlder: () => { if (query.hasNextPage && !query.isFetchingNextPage) void query.fetchNextPage(); },
  };
}

export function useSendConversationMessage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      conversationId,
      content,
      messageType = "in_app",
      sendViaSMS = false,
      recipientType,
      recipientId,
      recipientName,
      recipientPhone,
    }: {
      conversationId: string;
      content: string;
      messageType?: "in_app" | "sms";
      sendViaSMS?: boolean;
      recipientType?: string;
      recipientId?: string;
      recipientName?: string;
      recipientPhone?: string;
    }) => {
      if (!user) throw new Error("Not authenticated");

      // Insert message into conversation_messages
      const { data, error } = await supabase
        .from("conversation_messages")
        .insert({
          conversation_id: conversationId,
          sender_type: "user",
          sender_id: user.id,
          content,
          message_type: sendViaSMS ? "sms" : messageType,
        })
        .select()
        .single();

      if (error) throw error;

      // Ensure current user has a participant row on this conversation
      // (covers admins replying inside threads they don't own).
      try {
        const { data: existingParticipant } = await supabase
          .from("conversation_participants")
          .select("id")
          .eq("conversation_id", conversationId)
          .eq("participant_type", "user")
          .eq("participant_id", user.id)
          .maybeSingle();
        if (!existingParticipant) {
          await supabase.from("conversation_participants").insert({
            conversation_id: conversationId,
            participant_type: "user",
            participant_id: user.id,
            unread_count: 0,
          });
        }
      } catch (e) {
        // Ignore duplicate-key or race errors
      }

      // If SMS delivery requested, send via edge function. A failed text keeps the note in the thread
      // (as an in-app message) and reports why it was not delivered.
      let smsFailure: { title: string; description: string } | null = null;
      if (sendViaSMS && recipientPhone && recipientType && recipientId && recipientName) {
        try {
          const { error: smsError } = await supabase.functions.invoke("send-sms", {
            body: {
              recipientType,
              recipientId,
              recipientName,
              recipientPhone,
              content,
            },
          });

          if (smsError) {
            console.error("Failed to send SMS:", smsError);
            let detail: { errorTitle?: string; errorDescription?: string; error?: string } = {};
            try { detail = await (smsError as { context?: Response }).context?.json?.() ?? {}; } catch { /* no readable body */ }
            smsFailure = {
              title: detail.errorTitle || "Text not sent",
              description: detail.errorDescription || detail.error || "The text could not be delivered. The message was saved in the thread only.",
            };
            // Update message type back to in_app if SMS failed
            await supabase
              .from("conversation_messages")
              .update({ message_type: "in_app" })
              .eq("id", data.id);
          }
        } catch (smsErr) {
          console.error("SMS sending error:", smsErr);
          smsFailure = { title: "Text not sent", description: "Could not reach the texting service. The message was saved in the thread only." };
        }
      }

      return { ...data, smsFailure };
    },
    onSuccess: (_, variables) => {
      void refreshOnly(queryClient, ["conversation-messages", variables.conversationId]);
      void refreshOnly(queryClient, ["conversations"]);
    },
  });
}


export function useGetOrCreateConversation() {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      participantType,
      participantId,
    }: {
      participantType: "user" | "personnel" | "customer" | "applicant";
      participantId: string;
    }) => {
      if (!user) throw new Error("Not authenticated");

      // Contact-scoped lookup: find ANY conversation for this contact,
      // regardless of which user opened it originally.
      const { data: existingConv } = await supabase
        .from("conversations")
        .select("*")
        .or(
          `and(participant_2_type.eq.${participantType},participant_2_id.eq.${participantId}),and(participant_1_type.eq.${participantType},participant_1_id.eq.${participantId})`
        )
        .order("last_message_at", { ascending: false, nullsFirst: false })
        .limit(1)
        .maybeSingle();

      const ensureCurrentUserParticipant = async (conversationId: string) => {
        try {
          const { data: existingParticipant } = await supabase
            .from("conversation_participants")
            .select("id")
            .eq("conversation_id", conversationId)
            .eq("participant_type", "user")
            .eq("participant_id", user.id)
            .maybeSingle();
          if (!existingParticipant) {
            await supabase.from("conversation_participants").insert({
              conversation_id: conversationId,
              participant_type: "user",
              participant_id: user.id,
              unread_count: 0,
            });
          }
        } catch (e) {
          // Ignore duplicate-key or race errors
        }
      };

      if (existingConv) {
        await ensureCurrentUserParticipant(existingConv.id);
        return existingConv;
      }

      // Create new conversation (current user becomes participant_1)
      const { data: newConv, error: convError } = await supabase
        .from("conversations")
        .insert({
          participant_1_type: "user",
          participant_1_id: user.id,
          participant_2_type: participantType,
          participant_2_id: participantId,
        })
        .select()
        .single();

      if (convError) throw convError;

      // Create participant records for tracking unread counts
      await supabase.from("conversation_participants").insert([
        {
          conversation_id: newConv.id,
          participant_type: "user",
          participant_id: user.id,
          unread_count: 0,
        },
        {
          conversation_id: newConv.id,
          participant_type: participantType,
          participant_id: participantId,
          unread_count: 0,
        },
      ]);

      await ensureCurrentUserParticipant(newConv.id);

      return newConv;
    },
    onSuccess: () => {
      void refreshOnly(queryClient, ["conversations"]);
    },
  });
}


export function useMarkConversationAsRead() {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (conversationId: string) => {
      if (!user) throw new Error("Not authenticated");

      const now = new Date().toISOString();

      // Update participant's unread count
      const { error: participantError } = await supabase
        .from("conversation_participants")
        .update({
          unread_count: 0,
          last_read_at: now,
        })
        .eq("conversation_id", conversationId)
        .eq("participant_type", "user")
        .eq("participant_id", user.id);

      if (participantError) throw participantError;

      // Mark all messages NOT sent by current user as read
      const { error: messagesError } = await supabase
        .from("conversation_messages")
        .update({ read_at: now })
        .eq("conversation_id", conversationId)
        .is("read_at", null)
        .neq("sender_id", user.id);

      if (messagesError) throw messagesError;
    },
    // The badge and the list are updated in place; nothing is asked from the server again.
    onMutate: (conversationId) => {
      const now = new Date().toISOString();
      queryClient.setQueryData<Conversation[]>(myListKey(user?.id), (list) => markReadInList(list, conversationId));
      queryClient.setQueryData<InfiniteData<ConversationMessage[]>>(["conversation-messages", conversationId], (d) =>
        d && ({ ...d, pages: d.pages.map((pg) => pg.map((m) => (!m.read_at && m.sender_id !== user?.id ? { ...m, read_at: now } : m))) }));
    },
    onError: () => { void refreshOnly(queryClient, ["conversations"]); },
  });
}



/** Unread messages across my conversations: read from the same cached list the inbox uses, so it costs no request of its own. */
export function useTotalUnreadCount() {
  const { user } = useAuth();
  useConversationLive();
  return useQuery({
    queryKey: myListKey(user?.id),
    queryFn: () => fetchConversationList(false) as Promise<Conversation[]>,
    enabled: !!user,
    staleTime: LIST_STALE_MS,
    select: totalUnread,
  });
}

export function useDeleteConversationMessage() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (messageId: string) => {
      const { error } = await supabase
        .from("conversation_messages")
        .delete()
        .eq("id", messageId);

      if (error) throw error;
    },
    onSuccess: () => {
      void refreshOnly(queryClient, ["conversation-messages"]);
      void refreshOnly(queryClient, ["conversations"]);
    },
  });
}

export function useDeleteConversation() {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (conversationId: string) => {
      // Delete messages first (foreign key constraint)
      const { error: messagesError } = await supabase
        .from("conversation_messages")
        .delete()
        .eq("conversation_id", conversationId);

      if (messagesError) throw messagesError;

      // Delete participants
      const { error: participantsError } = await supabase
        .from("conversation_participants")
        .delete()
        .eq("conversation_id", conversationId);

      if (participantsError) throw participantsError;

      // Delete the conversation
      const { error } = await supabase
        .from("conversations")
        .delete()
        .eq("id", conversationId);

      if (error) throw error;
    },
    onSuccess: () => {
      void refreshOnly(queryClient, ["conversations"]);
    },
  });
}
