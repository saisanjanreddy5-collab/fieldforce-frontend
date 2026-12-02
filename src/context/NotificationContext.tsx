import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { App } from "antd";
import { useNavigate } from "react-router-dom";
import * as notificationApi from "../api/notification-api";
import type { AppNotification, DataChange } from "../api/notification-api";
import { CLIENT_ID } from "../api/api-client";
import { NotificationIcon } from "../components/notifications/notification-visuals";

type DesktopPermission = NotificationPermission | "unsupported";

interface NotificationContextValue {
  unreadCount: number;
  setUnreadCount: (count: number) => void;
  /** Lists call this to hear about new alerts as they arrive (to prepend them). */
  onNewNotification: (listener: (n: AppNotification) => void) => () => void;
  /** Screens call this to hear that records changed elsewhere (see use-live-refresh). */
  onDataChanged: (listener: (c: DataChange) => void) => () => void;
  /** Opens what the alert is about and marks it read. */
  openNotification: (n: AppNotification) => void;
  desktopPermission: DesktopPermission;
  requestDesktopPermission: () => Promise<void>;
}

const NotificationContext = createContext<NotificationContextValue | undefined>(undefined);

const supportsDesktop = typeof window !== "undefined" && "Notification" in window;

// Which screens an alert's record lives on (see use-live-refresh topics).
const ALERT_TOPIC: Record<string, string> = {
  lead: "leads",
  activity: "activities",
  leave_request: "leave",
  expense_claim: "expenses",
  opportunity: "opportunities",
};
function changeFromAlert(n: AppNotification): DataChange | null {
  const leadId = typeof n.data?.leadId === "string" ? n.data.leadId : undefined;
  if (n.type === "leads_bulk_assigned") return { topic: "leads" };
  const topic = n.entityType ? ALERT_TOPIC[n.entityType] : undefined;
  if (!topic) return null;
  return {
    topic,
    id: n.entityId ?? undefined,
    leadId: n.entityType === "lead" ? (n.entityId ?? undefined) : leadId,
    opportunityId: n.entityType === "opportunity" ? (n.entityId ?? undefined) : undefined,
  };
}

// Keeps "(3) CRM" in the browser tab while there are unread alerts.
function setTabTitle(count: number) {
  const base = document.title.replace(/^\(\d+\+?\)\s/, "");
  document.title = count > 0 ? `(${count > 99 ? "99+" : count}) ${base}` : base;
}

// One live connection per signed-in tab: keeps the unread count current,
// pops a small card in the corner when an alert arrives while the CRM is
// in front, and a desktop notification when it's in a background tab.
export function NotificationProvider({ children }: { children: ReactNode }) {
  const { notification } = App.useApp();
  const navigate = useNavigate();
  const [unreadCount, setUnreadCount] = useState(0);
  const [desktopPermission, setDesktopPermission] = useState<DesktopPermission>(
    supportsDesktop ? Notification.permission : "unsupported"
  );
  const listeners = useRef(new Set<(n: AppNotification) => void>());
  const dataListeners = useRef(new Set<(c: DataChange) => void>());

  const openNotification = useCallback(
    (n: AppNotification) => {
      if (!n.isRead) {
        notificationApi
          .markNotificationRead(n.id)
          .then((r) => setUnreadCount(r.unreadCount))
          .catch(() => undefined);
      }
      notification.destroy(n.id);
      if (n.link) navigate(n.link);
    },
    [navigate, notification]
  );

  // The stream handler is set up once; it reads the latest openNotification
  // through this ref.
  const openRef = useRef(openNotification);
  useEffect(() => {
    openRef.current = openNotification;
  }, [openNotification]);

  useEffect(() => {
    let connectedBefore = false;
    const stop = notificationApi.openNotificationStream((e) => {
      if (e.event === "data_changed") {
        // This tab's own changes are already on its screen.
        if (e.data.origin === CLIENT_ID) return;
        dataListeners.current.forEach((listener) => listener(e.data));
        return;
      }
      if (e.event === "ready") {
        setUnreadCount(e.data.unreadCount);
        // Back after the connection dropped (wifi, laptop asleep, server
        // restart): changes may have been missed - every screen reloads once.
        if (connectedBefore) dataListeners.current.forEach((listener) => listener({ topic: "*" }));
        connectedBefore = true;
        return;
      }
      if (e.event === "unread_count") {
        setUnreadCount(e.data.unreadCount);
        return;
      }
      const n = e.data.notification;
      setUnreadCount(e.data.unreadCount);
      listeners.current.forEach((listener) => listener(n));
      // An alert also means its record changed - screens showing it refresh,
      // even when the change came from a scheduled job rather than a person.
      const change = changeFromAlert(n);
      if (change) dataListeners.current.forEach((listener) => listener(change));

      if (document.visibilityState === "visible") {
        notification.open({
          key: n.id,
          title: n.title,
          description: n.body ?? undefined,
          icon: <NotificationIcon notification={n} size={28} />,
          placement: "topRight",
          duration: n.priority === "high" ? 10 : 6,
          className: "ntf-toast",
          onClick: () => openRef.current(n),
        });
      } else if (supportsDesktop && Notification.permission === "granted") {
        const desktop = new Notification(n.title, { body: n.body ?? undefined, tag: n.id, icon: "/favicon.png" });
        desktop.onclick = () => {
          window.focus();
          openRef.current(n);
          desktop.close();
        };
      }
    });
    return stop;
  }, [notification]);

  useEffect(() => setTabTitle(unreadCount), [unreadCount]);
  useEffect(() => () => setTabTitle(0), []);

  const onNewNotification = useCallback((listener: (n: AppNotification) => void) => {
    listeners.current.add(listener);
    return () => {
      listeners.current.delete(listener);
    };
  }, []);

  const onDataChanged = useCallback((listener: (c: DataChange) => void) => {
    dataListeners.current.add(listener);
    return () => {
      dataListeners.current.delete(listener);
    };
  }, []);

  const requestDesktopPermission = useCallback(async () => {
    if (!supportsDesktop) return;
    setDesktopPermission(await Notification.requestPermission());
  }, []);

  return (
    <NotificationContext.Provider
      value={{ unreadCount, setUnreadCount, onNewNotification, onDataChanged, openNotification, desktopPermission, requestDesktopPermission }}
    >
      {children}
    </NotificationContext.Provider>
  );
}

export function useNotifications(): NotificationContextValue {
  const ctx = useContext(NotificationContext);
  if (!ctx) throw new Error("useNotifications must be used inside NotificationProvider");
  return ctx;
}
