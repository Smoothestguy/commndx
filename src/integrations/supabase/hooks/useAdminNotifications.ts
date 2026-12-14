import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { applyCategory, NOTIFICATIONS_PAGE_SIZE, type NotificationCategoryFilter } from "@/lib/notificationCategories";

export interface AdminNotification {
  id: string;
  user_id: string;
  title: string;
  message: string;
  notification_type: string;
  is_read: boolean;
  link_url: string | null;
  related_id: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
  // New fields for priority and escalation
  priority?: string | null;
  escalation_count?: number | null;
  escalated_at?: string | null;
  group_key?: string | null;
  count?: number | null;
}

/** The bell is refreshed on a timer and when the window regains focus; it no longer holds a live database subscription. */
const NOTIFICATION_REFRESH = { refetchInterval: 60_000, refetchOnWindowFocus: true, staleTime: 30_000 } as const;
/** Highest number the bell shows; anything above reads "99+". */
export const UNREAD_BADGE_CAP = 99;
export const unreadBadge = (n: number) => (n > UNREAD_BADGE_CAP ? `${UNREAD_BADGE_CAP}+` : String(n));

/**
 * The newest notifications in a view (the bell uses the default: everything).
 * The category is filtered by the server, so a category view is never limited to what the
 * latest notifications of every kind happen to contain. The page loads further pages with useNotificationPages.
 */
export function useAdminNotifications({ category = "all", unreadOnly = false }: { category?: NotificationCategoryFilter; unreadOnly?: boolean } = {}) {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: ["admin-notifications", user?.id, "latest", category, unreadOnly],
    queryFn: async () => {
      if (!user) return [];
      
      let q = supabase
        .from("admin_notifications")
        .select("*")
        .eq("user_id", user.id);
      if (unreadOnly) q = q.eq("is_read", false);
      const { data, error } = await applyCategory(q, category)
        .order("created_at", { ascending: false })
        .limit(NOTIFICATIONS_PAGE_SIZE);

      if (error) throw error;
      return data as AdminNotification[];
    },
    enabled: !!user,
    ...NOTIFICATION_REFRESH,
  });


  return query;
}

export function useUnreadNotificationCount() {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: ["admin-notifications-unread-count", user?.id],
    queryFn: async () => {
      if (!user) return 0;
      
      // Capped, not exact: the badge only ever shows up to "99+", so the server stops counting at 100.
      const { data, error } = await supabase
        .from("admin_notifications")
        .select("id")
        .eq("user_id", user.id)
        .eq("is_read", false)
        .limit(UNREAD_BADGE_CAP + 1);

      if (error) throw error;
      return data?.length ?? 0;
    },
    enabled: !!user,
    ...NOTIFICATION_REFRESH,
  });


  return query;
}

export function useMarkNotificationRead() {
  const queryClient = useQueryClient();
  const { user } = useAuth();

  return useMutation({
    mutationFn: async (notificationId: string) => {
      const { error } = await supabase
        .from("admin_notifications")
        .update({ is_read: true })
        .eq("id", notificationId);

      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-notifications", user?.id] });
      queryClient.invalidateQueries({ queryKey: ["admin-notifications-unread-count", user?.id] });
    },
  });
}

export function useMarkAllNotificationsRead() {
  const queryClient = useQueryClient();
  const { user } = useAuth();

  return useMutation({
    // With a category, only that category's unread notifications are marked; without one, all of them (as before).
    mutationFn: async (category: NotificationCategoryFilter | void) => {
      if (!user) return;
      
      const { error } = await applyCategory(
        supabase
          .from("admin_notifications")
          .update({ is_read: true })
          .eq("user_id", user.id)
          .eq("is_read", false),
        category || "all",
      );

      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-notifications", user?.id] });
      queryClient.invalidateQueries({ queryKey: ["admin-notifications-unread-count", user?.id] });
    },
  });
}

export function useDeleteNotification() {
  const queryClient = useQueryClient();
  const { user } = useAuth();

  return useMutation({
    mutationFn: async (notificationId: string) => {
      const { error } = await supabase
        .from("admin_notifications")
        .delete()
        .eq("id", notificationId);

      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-notifications", user?.id] });
      queryClient.invalidateQueries({ queryKey: ["admin-notifications-unread-count", user?.id] });
    },
  });
}

export function useBulkDeleteNotifications() {
  const queryClient = useQueryClient();
  const { user } = useAuth();

  return useMutation({
    mutationFn: async (notificationIds: string[]) => {
      const { error } = await supabase
        .from("admin_notifications")
        .delete()
        .in("id", notificationIds);

      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-notifications", user?.id] });
      queryClient.invalidateQueries({ queryKey: ["admin-notifications-unread-count", user?.id] });
    },
  });
}
