import { useCallback, useEffect, useRef, useState } from "react";
import { App } from "antd";
import * as notificationApi from "../api/notification-api";
import type { AppNotification, NotificationCategory } from "../api/notification-api";
import { useNotifications } from "../context/NotificationContext";
import { errorMessageFrom } from "../utils/api-error";

// The list behind both the bell panel and the Notifications page: loads a
// page, adds new alerts to the top as they arrive live, and does the
// read/unread/remove actions straight away on screen (then on the server).
export function useNotificationFeed({
  status,
  category,
  limit,
  enabled = true,
}: {
  status: "all" | "unread";
  category?: NotificationCategory;
  limit: number;
  enabled?: boolean;
}) {
  const { message } = App.useApp();
  const { setUnreadCount, onNewNotification } = useNotifications();
  const [items, setItems] = useState<AppNotification[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestId = useRef(0);

  const reload = useCallback(() => {
    const id = ++requestId.current;
    setLoading(true);
    setError(null);
    notificationApi
      .listNotifications({ status, category, limit })
      .then((page) => {
        if (id !== requestId.current) return;
        setItems(page.items);
        setCursor(page.nextCursor);
        setUnreadCount(page.unreadCount);
      })
      .catch((err) => id === requestId.current && setError(errorMessageFrom(err, "Couldn't load notifications")))
      .finally(() => id === requestId.current && setLoading(false));
  }, [status, category, limit, setUnreadCount]);

  useEffect(() => {
    if (enabled) reload();
  }, [enabled, reload]);

  useEffect(
    () =>
      onNewNotification((n) => {
        if (category && n.category !== category) return;
        setItems((prev) => (prev.some((p) => p.id === n.id) ? prev : [n, ...prev]));
      }),
    [onNewNotification, category]
  );

  const loadMore = useCallback(() => {
    if (!cursor) return;
    const id = requestId.current;
    setLoadingMore(true);
    notificationApi
      .listNotifications({ status, category, limit, cursor })
      .then((page) => {
        if (id !== requestId.current) return;
        setItems((prev) => [...prev, ...page.items.filter((n) => !prev.some((p) => p.id === n.id))]);
        setCursor(page.nextCursor);
        setUnreadCount(page.unreadCount);
      })
      .catch((err) => message.error(errorMessageFrom(err, "Couldn't load more notifications")))
      .finally(() => setLoadingMore(false));
  }, [cursor, status, category, limit, setUnreadCount, message]);

  const setReadLocally = (id: string, isRead: boolean) =>
    setItems((prev) => prev.map((p) => (p.id === id ? { ...p, isRead, readAt: isRead ? new Date().toISOString() : null } : p)));

  const toggleRead = useCallback(
    (n: AppNotification) => {
      setReadLocally(n.id, !n.isRead);
      notificationApi
        .markNotificationRead(n.id, !n.isRead)
        .then((r) => setUnreadCount(r.unreadCount))
        .catch((err) => {
          setReadLocally(n.id, n.isRead);
          message.error(errorMessageFrom(err, "Couldn't update the notification"));
        });
    },
    [setUnreadCount, message]
  );

  const remove = useCallback(
    (n: AppNotification) => {
      setItems((prev) => prev.filter((p) => p.id !== n.id));
      notificationApi
        .deleteNotification(n.id)
        .then(setUnreadCount)
        .catch((err) => {
          message.error(errorMessageFrom(err, "Couldn't remove the notification"));
          reload();
        });
    },
    [setUnreadCount, message, reload]
  );

  const markAllRead = useCallback(() => {
    const before = items;
    setItems((prev) => prev.map((p) => (p.isRead ? p : { ...p, isRead: true, readAt: new Date().toISOString() })));
    notificationApi
      .markAllNotificationsRead(category)
      .then(setUnreadCount)
      .catch((err) => {
        setItems(before);
        message.error(errorMessageFrom(err, "Couldn't mark everything as read"));
      });
  }, [items, category, setUnreadCount, message]);

  return { items, loading, loadingMore, error, hasMore: Boolean(cursor), reload, loadMore, toggleRead, remove, markAllRead, setReadLocally };
}
