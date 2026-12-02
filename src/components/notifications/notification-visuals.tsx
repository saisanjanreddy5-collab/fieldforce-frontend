import {
  CalendarOutlined,
  ClockCircleOutlined,
  FallOutlined,
  ScheduleOutlined,
  ShareAltOutlined,
  SunOutlined,
  TrophyOutlined,
  CheckCircleFilled,
  CloseCircleFilled,
  EnvironmentOutlined,
  HourglassOutlined,
  PhoneOutlined,
  SwapOutlined,
  UserAddOutlined,
  VideoCameraOutlined,
  WalletOutlined,
} from "@ant-design/icons";
import type { ReactNode } from "react";
import type { AppNotification, NotificationCategory } from "../../api/notification-api";

export const CATEGORY_LABELS: Record<NotificationCategory, string> = {
  leads: "Leads",
  activities: "Reminders",
  approvals: "Approvals",
  deals: "Deals",
};

type Tone = "blue" | "slate" | "amber" | "violet" | "teal" | "green" | "red";

function visualFor(n: AppNotification): { icon: ReactNode; tone: Tone } {
  const decision = n.data?.decision;
  switch (n.type) {
    case "lead_assigned":
    case "leads_bulk_assigned":
      return { icon: <UserAddOutlined />, tone: "blue" };
    case "lead_reassigned_away":
      return { icon: <SwapOutlined />, tone: "slate" };
    case "lead_waiting_for_field":
      return { icon: <HourglassOutlined />, tone: "amber" };
    case "lead_shared":
      return { icon: <ShareAltOutlined />, tone: "blue" };
    case "activity_assigned":
      return { icon: <ScheduleOutlined />, tone: "violet" };
    case "activity_overdue":
      return { icon: <ClockCircleOutlined />, tone: "red" };
    case "daily_summary":
      return { icon: <SunOutlined />, tone: "amber" };
    case "approval_overdue":
      return { icon: <HourglassOutlined />, tone: "amber" };
    case "deal_won":
      return { icon: <TrophyOutlined />, tone: "green" };
    case "deal_lost":
      return { icon: <FallOutlined />, tone: "slate" };
    case "activity_reminder": {
      const kind = n.data?.activityType;
      if (kind === "teams_meeting") return { icon: <VideoCameraOutlined />, tone: "violet" };
      if (kind === "site_visit") return { icon: <EnvironmentOutlined />, tone: "violet" };
      return { icon: <PhoneOutlined />, tone: "violet" };
    }
    case "leave_approval_requested":
      return { icon: <CalendarOutlined />, tone: "teal" };
    case "expense_approval_requested":
      return { icon: <WalletOutlined />, tone: "teal" };
    case "expense_claim_paid":
      return { icon: <WalletOutlined />, tone: "green" };
    case "leave_request_decided":
    case "expense_claim_decided":
      return decision === "rejected" ? { icon: <CloseCircleFilled />, tone: "red" } : { icon: <CheckCircleFilled />, tone: "green" };
    default:
      return { icon: <UserAddOutlined />, tone: "slate" };
  }
}

export function NotificationIcon({ notification, size = 36 }: { notification: AppNotification; size?: number }) {
  const { icon, tone } = visualFor(notification);
  return (
    <span className={`ntf-icon ntf-icon--${tone}`} style={{ width: size, height: size, fontSize: Math.round(size * 0.44) }} aria-hidden>
      {icon}
    </span>
  );
}

const TIME = new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit", hour12: true });
const DAY = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short" });

function startOfDay(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/** "Just now", "5 min ago", "2 h ago", "Yesterday, 3:15 pm", "3 Dec, 3:15 pm". */
export function relativeTime(iso: string, now = new Date()): string {
  const date = new Date(iso);
  const minutes = Math.floor((now.getTime() - date.getTime()) / 60_000);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes} min ago`;
  const days = Math.round((startOfDay(now) - startOfDay(date)) / 86_400_000);
  if (days === 0) return `${Math.floor(minutes / 60)} h ago`;
  if (days === 1) return `Yesterday, ${TIME.format(date)}`;
  return `${DAY.format(date)}, ${TIME.format(date)}`;
}

export function dateGroup(iso: string, now = new Date()): "Today" | "Yesterday" | "Earlier" {
  const days = Math.round((startOfDay(now) - startOfDay(new Date(iso))) / 86_400_000);
  return days <= 0 ? "Today" : days === 1 ? "Yesterday" : "Earlier";
}

/** Consecutive runs of the same day group, in order. */
export function groupByDay(items: AppNotification[]): { label: string; items: AppNotification[] }[] {
  const groups: { label: string; items: AppNotification[] }[] = [];
  for (const item of items) {
    const label = dateGroup(item.createdAt);
    const last = groups[groups.length - 1];
    if (last && last.label === label) last.items.push(item);
    else groups.push({ label, items: [item] });
  }
  return groups;
}
