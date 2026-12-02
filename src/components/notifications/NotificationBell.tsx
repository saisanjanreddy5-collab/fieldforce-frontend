import { useState } from "react";
import { Badge, Button, Drawer, Popover, Segmented, Skeleton } from "antd";
import { BellOutlined, CloseOutlined, DesktopOutlined, SettingOutlined } from "@ant-design/icons";
import { useNavigate } from "react-router-dom";
import { useNotifications } from "../../context/NotificationContext";
import { useNotificationFeed } from "../../hooks/use-notification-feed";
import type { AppNotification } from "../../api/notification-api";
import { NotificationItem } from "./NotificationItem";
import { groupByDay } from "./notification-visuals";
import { useIsMobile } from "../../hooks/use-is-mobile";

// The bell in the header: a red count of unread alerts, and a panel with
// the latest ones (All / Unread), grouped Today / Yesterday / Earlier. On a
// phone the panel opens as a full-screen sheet (a dropdown would not fit).
export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const isMobile = useIsMobile();
  const [tab, setTab] = useState<"all" | "unread">("all");
  const navigate = useNavigate();
  const { unreadCount, openNotification, desktopPermission, requestDesktopPermission } = useNotifications();
  const feed = useNotificationFeed({ status: tab, limit: 15, enabled: open });

  const handleOpen = (n: AppNotification) => {
    feed.setReadLocally(n.id, true);
    setOpen(false);
    openNotification(n);
  };

  const list = () => {
    if (feed.loading && feed.items.length === 0) {
      return (
        <div style={{ padding: "8px 16px" }}>
          <Skeleton active avatar paragraph={{ rows: 2 }} />
          <Skeleton active avatar paragraph={{ rows: 2 }} />
        </div>
      );
    }
    if (feed.error) {
      return (
        <div className="ntf-empty">
          <div className="ntf-empty__text">{feed.error}</div>
          <Button size="small" onClick={feed.reload}>
            Try again
          </Button>
        </div>
      );
    }
    if (feed.items.length === 0) {
      return (
        <div className="ntf-empty">
          <span className="ntf-empty__icon">
            <BellOutlined />
          </span>
          <div className="ntf-empty__title">{tab === "unread" ? "You're all caught up" : "No notifications yet"}</div>
          <div className="ntf-empty__text">
            {tab === "unread" ? "Nothing new since you last looked." : "New leads, reminders and approvals will show up here."}
          </div>
        </div>
      );
    }
    return groupByDay(feed.items).map((group) => (
      <div key={group.label}>
        <div className="ntf-group">{group.label}</div>
        {group.items.map((n) => (
          <NotificationItem key={n.id} notification={n} onOpen={handleOpen} onToggleRead={feed.toggleRead} />
        ))}
      </div>
    ));
  };

  const panel = (
    <div className={`ntf-panel${isMobile ? " ntf-panel--sheet" : ""}`} role="dialog" aria-label="Notifications">
      <div className="ntf-panel__head">
        <span className="ntf-panel__title">Notifications</span>
        <span className="ntf-panel__head-actions">
          <Button type="link" size="small" disabled={unreadCount === 0} onClick={feed.markAllRead} style={{ paddingInline: 0 }}>
            Mark all as read
          </Button>
          {/* A plain browser hint, not a Tooltip: the Tooltip could open over
              the All / Unread tabs and block them. */}
          <Button
            type="text"
            size="small"
            aria-label="Alert settings"
            title="Alert settings"
            icon={<SettingOutlined />}
            onClick={() => {
              setOpen(false);
              navigate("/notifications/settings");
            }}
          />
          {isMobile && <Button type="text" size="small" aria-label="Close" icon={<CloseOutlined />} onClick={() => setOpen(false)} />}
        </span>
      </div>
      <div className="ntf-panel__tabs">
        <Segmented
          block
          size="small"
          value={tab}
          onChange={(v) => setTab(v as "all" | "unread")}
          options={[
            { label: "All", value: "all" },
            { label: unreadCount > 0 ? `Unread (${unreadCount > 99 ? "99+" : unreadCount})` : "Unread", value: "unread" },
          ]}
        />
      </div>
      {desktopPermission === "default" && (
        <div className="ntf-desktop">
          <DesktopOutlined className="ntf-desktop__icon" />
          <span className="ntf-desktop__text">Get a pop-up on your computer for new alerts, even when this tab is in the background.</span>
          <Button size="small" onClick={() => void requestDesktopPermission()}>
            Turn on
          </Button>
        </div>
      )}
      <div className="ntf-panel__list">{list()}</div>
      <div className="ntf-panel__foot">
        <Button
          type="link"
          block
          onClick={() => {
            setOpen(false);
            navigate("/notifications");
          }}
        >
          View all notifications
        </Button>
      </div>
    </div>
  );

  const bell = (
    <Badge count={unreadCount} size="small" overflowCount={99} offset={[-6, 6]}>
      <Button
        type="text"
        shape="circle"
        className="ntf-bell"
        aria-label={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : "Notifications"}
        icon={<BellOutlined style={{ fontSize: 18 }} />}
        onClick={isMobile ? () => setOpen(true) : undefined}
      />
    </Badge>
  );

  if (isMobile) {
    return (
      <>
        {bell}
        <Drawer
          open={open}
          onClose={() => setOpen(false)}
          placement="right"
          size="100%"
          closable={false}
          destroyOnHidden
          styles={{ body: { padding: 0, display: "flex" } }}
        >
          {panel}
        </Drawer>
      </>
    );
  }

  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      trigger="click"
      placement="bottomRight"
      arrow={false}
      content={panel}
      classNames={{ root: "ntf-popover" }}
      destroyOnHidden
    >
      {bell}
    </Popover>
  );
}
