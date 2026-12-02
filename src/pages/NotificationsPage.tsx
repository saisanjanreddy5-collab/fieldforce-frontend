import { useState } from "react";
import { Button, Skeleton, Space, Tag, Typography } from "antd";
import { BellOutlined, CheckOutlined, SettingOutlined } from "@ant-design/icons";
import { Link } from "react-router-dom";
import { useNotifications } from "../context/NotificationContext";
import { useNotificationFeed } from "../hooks/use-notification-feed";
import type { NotificationCategory } from "../api/notification-api";
import { NotificationItem } from "../components/notifications/NotificationItem";
import { CATEGORY_LABELS, groupByDay } from "../components/notifications/notification-visuals";
import { appTokens } from "../utils/design-system";

const { Title, Text } = Typography;

const CATEGORIES = Object.keys(CATEGORY_LABELS) as NotificationCategory[];

// Every alert of the signed-in person, newest first - the full history behind
// the bell, with filters. Same list and actions the mobile app has.
export default function NotificationsPage() {
  const [status, setStatus] = useState<"all" | "unread">("all");
  const [category, setCategory] = useState<NotificationCategory | undefined>();
  const { unreadCount, openNotification } = useNotifications();
  const feed = useNotificationFeed({ status, category, limit: 30 });

  const content = () => {
    if (feed.loading && feed.items.length === 0) {
      return (
        <div style={{ padding: 16 }}>
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} active avatar paragraph={{ rows: 1 }} />
          ))}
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
        <div className="ntf-empty" style={{ padding: "56px 16px" }}>
          <span className="ntf-empty__icon">
            <BellOutlined />
          </span>
          <div className="ntf-empty__title">{status === "unread" ? "You're all caught up" : "No notifications here yet"}</div>
          <div className="ntf-empty__text">New leads, reminders and approvals will show up here.</div>
        </div>
      );
    }
    return (
      <>
        {groupByDay(feed.items).map((group) => (
          <div key={group.label}>
            <div className="ntf-group">{group.label}</div>
            {group.items.map((n) => (
              <NotificationItem
                key={n.id}
                notification={n}
                onOpen={(item) => {
                  feed.setReadLocally(item.id, true);
                  openNotification(item);
                }}
                onToggleRead={feed.toggleRead}
                onDelete={feed.remove}
              />
            ))}
          </div>
        ))}
        {feed.hasMore && (
          <div style={{ padding: 12, textAlign: "center" }}>
            <Button onClick={feed.loadMore} loading={feed.loadingMore}>
              Load older notifications
            </Button>
          </div>
        )}
      </>
    );
  };

  return (
    <div className="ntf-page">
      <div className="ntf-page__head">
        <div>
          <Title level={3} style={{ margin: 0, letterSpacing: -0.3, color: appTokens.textPrimary }}>
            Notifications
          </Title>
          <Text style={{ color: appTokens.textSecondary, fontSize: 13.5 }}>
            Your leads, reminders, approvals and deals - kept for 90 days
          </Text>
        </div>
        <Space size={8} wrap>
          <Button icon={<CheckOutlined />} disabled={unreadCount === 0} onClick={feed.markAllRead}>
            Mark all as read
          </Button>
          <Link to="/notifications/settings">
            <Button icon={<SettingOutlined />}>Alert settings</Button>
          </Link>
        </Space>
      </div>

      <div className="ntf-page__filters">
        <Space size={6} wrap>
          <Tag.CheckableTag checked={status === "all"} onChange={() => setStatus("all")}>
            All
          </Tag.CheckableTag>
          <Tag.CheckableTag checked={status === "unread"} onChange={() => setStatus("unread")}>
            Unread {unreadCount > 0 ? unreadCount : ""}
          </Tag.CheckableTag>
        </Space>
        <span className="ntf-page__divider" aria-hidden />
        <Space size={6} wrap>
          <Tag.CheckableTag checked={!category} onChange={() => setCategory(undefined)}>
            Everything
          </Tag.CheckableTag>
          {CATEGORIES.map((c) => (
            <Tag.CheckableTag key={c} checked={category === c} onChange={() => setCategory(c)}>
              {CATEGORY_LABELS[c]}
            </Tag.CheckableTag>
          ))}
        </Space>
      </div>

      <div className="ntf-page__list">{content()}</div>
    </div>
  );
}
