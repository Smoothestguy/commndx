import { useInfiniteQuery, useQueries, useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import {
  NOTIFICATION_CATEGORIES, NOTIFICATIONS_PAGE_SIZE, applyCategory, type NotificationCategoryFilter,
} from "@/lib/notificationCategories";
import type { AdminNotification } from "./useAdminNotifications";

export interface NotificationView { category: NotificationCategoryFilter; unreadOnly: boolean }

/**
 * Counts for the Notifications page only: nothing here runs on a timer, unlike the bell badge,
 * which stays capped at 99+. Keys start with the bell's keys so every read/delete refreshes them.
 */
async function countFor(userId: string, category: NotificationCategoryFilter, unreadOnly: boolean) {
  let q = supabase.from("admin_notifications").select("id", { count: "exact", head: true }).eq("user_id", userId);
  if (unreadOnly) q = q.eq("is_read", false);
  const { count, error } = await applyCategory(q, category);
  if (error) throw error;
  return count ?? 0;
}

/** The filtered list, 50 at a time, newest first. */
export function useNotificationPages({ category, unreadOnly }: NotificationView) {
  const { user } = useAuth();
  return useInfiniteQuery({
    queryKey: ["admin-notifications", user?.id, "pages", category, unreadOnly],
    initialPageParam: 0,
    queryFn: async ({ pageParam }) => {
      let q = supabase.from("admin_notifications").select("*").eq("user_id", user!.id);
      if (unreadOnly) q = q.eq("is_read", false);
      const { data, error } = await applyCategory(q, category)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .range(pageParam, pageParam + NOTIFICATIONS_PAGE_SIZE - 1);
      if (error) throw error;
      return (data ?? []) as AdminNotification[];
    },
    getNextPageParam: (last, pages) => (last.length < NOTIFICATIONS_PAGE_SIZE ? undefined : pages.length * NOTIFICATIONS_PAGE_SIZE),
    enabled: !!user,
    staleTime: 30_000,
  });
}

/** Unread count for every chip. */
export function useCategoryUnreadCounts() {
  const { user } = useAuth();
  const results = useQueries({
    queries: NOTIFICATION_CATEGORIES.map((c) => ({
      queryKey: ["admin-notifications-unread-count", user?.id, "category", c.id],
      queryFn: () => countFor(user!.id, c.id, true),
      enabled: !!user,
      staleTime: 30_000,
    })),
  });
  return Object.fromEntries(NOTIFICATION_CATEGORIES.map((c, i) => [c.id, results[i].data])) as Record<NotificationCategoryFilter, number | undefined>;
}

/** Unread count for one category (the bell's Onboarding shortcut asks only while it is open). */
export function useCategoryUnread(category: NotificationCategoryFilter, enabled = true) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["admin-notifications-unread-count", user?.id, "category", category],
    queryFn: () => countFor(user!.id, category, true),
    enabled: !!user && enabled,
    staleTime: 30_000,
  });
}

/** How many notifications the category holds in total, read or not. */
export function useCategoryTotal(category: NotificationCategoryFilter) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["admin-notifications", user?.id, "total", category],
    queryFn: () => countFor(user!.id, category, false),
    enabled: !!user,
    staleTime: 30_000,
  });
}
