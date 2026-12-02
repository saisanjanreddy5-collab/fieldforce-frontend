import { Button, Tooltip } from "antd";
import { CheckOutlined, DeleteOutlined, EyeInvisibleOutlined } from "@ant-design/icons";
import type { AppNotification } from "../../api/notification-api";
import { NotificationIcon, relativeTime } from "./notification-visuals";

// One alert row - the same in the bell panel and on the Notifications page.
// Click opens what it's about; the small buttons (shown on hover, always on
// touch screens) mark it read/unread or remove it.
export function NotificationItem({
  notification: n,
  onOpen,
  onToggleRead,
  onDelete,
}: {
  notification: AppNotification;
  onOpen: (n: AppNotification) => void;
  onToggleRead: (n: AppNotification) => void;
  onDelete?: (n: AppNotification) => void;
}) {
  return (
    <div
      role="button"
      tabIndex={0}
      className={`ntf-item${n.isRead ? "" : " ntf-item--unread"}`}
      onClick={() => onOpen(n)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onOpen(n);
        }
      }}
    >
      <NotificationIcon notification={n} />
      <div className="ntf-item__main">
        <div className="ntf-item__title">{n.title}</div>
        {n.body && <div className="ntf-item__body">{n.body}</div>}
        <div className="ntf-item__meta">
          <span>{relativeTime(n.createdAt)}</span>
          {n.priority === "high" && !n.isRead && <span className="ntf-item__flag">Needs attention</span>}
        </div>
      </div>
      <div className="ntf-item__side">
        <div className="ntf-item__actions" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
          <Tooltip title={n.isRead ? "Mark as unread" : "Mark as read"}>
            <Button
              size="small"
              type="text"
              aria-label={n.isRead ? "Mark as unread" : "Mark as read"}
              icon={n.isRead ? <EyeInvisibleOutlined /> : <CheckOutlined />}
              onClick={() => onToggleRead(n)}
            />
          </Tooltip>
          {onDelete && (
            <Tooltip title="Remove">
              <Button size="small" type="text" aria-label="Remove" icon={<DeleteOutlined />} onClick={() => onDelete(n)} />
            </Tooltip>
          )}
        </div>
        {!n.isRead && <span className="ntf-dot" aria-label="Unread" />}
      </div>
    </div>
  );
}
