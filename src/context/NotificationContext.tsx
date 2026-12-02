import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { App } from "antd";
import { useNavigate } from "react-router-dom";
import * as notificationApi from "../api/notification-api";
import type { AppNotification } from "../api/notification-api";
import { NotificationIcon } from "../components/notifications/notification-visuals";

type DesktopPermission = NotificationPermission | "unsupported";

interface NotificationContextValue {
  unreadCount: number;
  setUnreadCount: (count: number) => void;
  /** Lists call this to hear about new alerts as they arrive (to prepend them). */
  onNewNotification: (listener: (n: AppNotification) => void) => () => void;
  /** Opens what the alert is about and marks it read. */
  openNotification: (n: AppNotification) => void;
  desktopPermission: DesktopPermission;
  requestDesktopPermission: () => Promise<void>;
}

const NotificationContext = createContext<NotificationContextValue | undefined>(undefined);

const supportsDesktop = typeof window !== "undefined" && "Notification" in window;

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
    const stop = notificationApi.openNotificationStream((e) => {
      if (e.event === "ready" || e.event === "unread_count") {
        setUnreadCount(e.data.unreadCount);
        return;
      }
      const n = e.data.notification;
      setUnreadCount(e.data.unreadCount);
      listeners.current.forEach((listener) => listener(n));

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

  const requestDesktopPermission = useCallback(async () => {
    if (!supportsDesktop) return;
    setDesktopPermission(await Notification.requestPermission());
  }, []);

  return (
    <NotificationContext.Provider
      value={{ unreadCount, setUnreadCount, onNewNotification, openNotification, desktopPermission, requestDesktopPermission }}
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
