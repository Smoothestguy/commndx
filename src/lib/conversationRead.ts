/**
 * Whether opening a thread has anything to mark as read: my unread count for it, or a loaded message from someone
 * else that nobody has read yet. An already-read thread writes nothing when opened.
 */
export function needsMarkRead(unreadCount: number | undefined, messages: { read_at: string | null; sender_id: string }[], myId: string | undefined): boolean {
  return (unreadCount ?? 0) > 0 || messages.some((m) => !m.read_at && m.sender_id !== myId);
}

/** Display name for a participant: `null` from the server means the record is not visible to this user. */
export function participantLabel(type: string, name: string | null | undefined, all: boolean): string {
  if (type === "user") return name ? name : name === "" || all ? "Unknown User" : "Unknown";
  if (name == null) return "Unknown";
  return type === "customer" && all ? name || "Unknown" : name;
}

/** The list with one conversation's unread count set to zero (same array when nothing changes). */
export function markReadInList<T extends { id: string; unread_count?: number }>(list: T[] | undefined, conversationId: string): T[] | undefined {
  if (!list?.some((c) => c.id === conversationId && (c.unread_count ?? 0) > 0)) return list;
  return list.map((c) => (c.id === conversationId ? { ...c, unread_count: 0 } : c));
}

export const totalUnread = (list: { unread_count?: number }[] | undefined) => (list ?? []).reduce((sum, c) => sum + (c.unread_count || 0), 0);
