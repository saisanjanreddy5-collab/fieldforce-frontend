import { apiClient } from "./api-client";
import { getAccessToken } from "./token-storage";
import type { ApiSuccess } from "../types/api";

export type NotificationCategory = "leads" | "activities" | "approvals" | "deals";

// One alert for the signed-in person - the same shape the mobile app gets.
export interface AppNotification {
  id: string;
  type: string;
  category: NotificationCategory;
  priority: "normal" | "high";
  title: string;
  body: string | null;
  entityType: "lead" | "activity" | "leave_request" | "expense_claim" | "opportunity" | null;
  entityId: string | null;
  link: string | null;
  actor: { id: string; name: string } | null;
  data: Record<string, unknown>;
  isRead: boolean;
  readAt: string | null;
  createdAt: string;
}

export interface NotificationPage {
  items: AppNotification[];
  nextCursor: string | null;
  unreadCount: number;
}

export async function listNotifications(params: {
  status?: "all" | "unread";
  category?: NotificationCategory;
  cursor?: string;
  limit?: number;
}): Promise<NotificationPage> {
  const response = await apiClient.get<ApiSuccess<NotificationPage>>("/notifications", { params });
  return response.data.data;
}

export async function getUnreadCount(): Promise<number> {
  const response = await apiClient.get<ApiSuccess<{ unreadCount: number }>>("/notifications/unread-count");
  return response.data.data.unreadCount;
}

export async function markNotificationRead(id: string, read = true): Promise<{ notification: AppNotification; unreadCount: number }> {
  const response = await apiClient.post<ApiSuccess<{ notification: AppNotification; unreadCount: number }>>(
    `/notifications/${id}/${read ? "read" : "unread"}`
  );
  return response.data.data;
}

export async function markAllNotificationsRead(category?: NotificationCategory): Promise<number> {
  const response = await apiClient.post<ApiSuccess<{ updated: number; unreadCount: number }>>(
    "/notifications/read-all",
    category ? { category } : {}
  );
  return response.data.data.unreadCount;
}

export async function deleteNotification(id: string): Promise<number> {
  const response = await apiClient.delete<ApiSuccess<{ unreadCount: number }>>(`/notifications/${id}`);
  return response.data.data.unreadCount;
}

export type StreamEvent =
  | { event: "ready"; data: { unreadCount: number } }
  | { event: "notification"; data: { notification: AppNotification; unreadCount: number } }
  | { event: "unread_count"; data: { unreadCount: number } }
  | { event: "data_changed"; data: DataChange };

// "This kind of record changed" (no data - screens reload through the normal
// APIs). topic = the API area: leads, opportunities, activities, quotes,
// customers, leave, expenses, users, whatsapp, calls, ... "*" = maybe anything
// (sent after the live connection was down for a while).
export interface DataChange {
  topic: string;
  id?: string;
  leadId?: string;
  customerId?: string;
  opportunityId?: string;
  origin?: string;
}

// The live connection behind the bell (Server-Sent Events read with fetch,
// so the login token travels in a header like every other request). Calls
// onEvent for each message; reconnects by itself after a drop or when the
// server closes it because the token ran out. Returns a stop function.
export function openNotificationStream(onEvent: (e: StreamEvent) => void): () => void {
  let stopped = false;
  let controller: AbortController | null = null;
  let retryTimer: number | undefined;
  let failures = 0;

  const connect = async () => {
    if (stopped) return;
    try {
      // Goes through apiClient first, so an expiring token is refreshed
      // (and a dead session ends) before the stream opens with it.
      await getUnreadCount();
      const token = getAccessToken();
      if (!token || stopped) return;
      controller = new AbortController();
      const response = await fetch(`${import.meta.env.VITE_API_BASE_URL}/notifications/stream`, {
        headers: { Authorization: `Bearer ${token}`, Accept: "text/event-stream" },
        signal: controller.signal,
      });
      if (!response.ok || !response.body) throw new Error(`Stream refused (${response.status})`);
      failures = 0;
      const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += value;
        let split: number;
        while ((split = buffer.indexOf("\n\n")) >= 0) {
          const block = buffer.slice(0, split);
          buffer = buffer.slice(split + 2);
          let event = "message";
          const dataLines: string[] = [];
          for (const line of block.split("\n")) {
            if (line.startsWith("event:")) event = line.slice(6).trim();
            else if (line.startsWith("data:")) dataLines.push(line.slice(5).trimStart());
          }
          if (dataLines.length === 0) continue; // heartbeat / retry hint
          try {
            onEvent({ event, data: JSON.parse(dataLines.join("\n")) } as StreamEvent);
          } catch {
            // A malformed message is skipped, the stream carries on.
          }
        }
      }
    } catch {
      failures++;
    }
    if (stopped) return;
    // Back off on repeated failures (server down); a normal close (token
    // ran out) reconnects almost at once.
    const delay = failures === 0 ? 1000 : Math.min(30_000, 2000 * 2 ** Math.min(failures - 1, 4));
    retryTimer = window.setTimeout(connect, delay);
  };

  void connect();
  return () => {
    stopped = true;
    window.clearTimeout(retryTimer);
    controller?.abort();
  };
}

// ---------------- Alert settings ----------------

// One alert as a person sees it in their own settings. inApp = bell / alerts
// list, push = phone pop-up (only possible when inApp is on).
export interface AlertPreference {
  type: string;
  category: NotificationCategory;
  label: string;
  description: string;
  inApp: boolean;
  push: boolean;
  /** Required by the company - can't be turned off. */
  mandatory: boolean;
  /** Changed by the person themselves (else it follows the default). */
  isCustom: boolean;
  defaultInApp: boolean;
  defaultPush: boolean;
}

export interface AlertPreferences {
  categories: { key: NotificationCategory; label: string }[];
  items: AlertPreference[];
}

export async function getMyAlertSettings(): Promise<AlertPreferences> {
  const response = await apiClient.get<ApiSuccess<AlertPreferences>>("/notifications/preferences");
  return response.data.data;
}

export async function updateMyAlertSettings(items: { type: string; inApp: boolean; push: boolean }[]): Promise<AlertPreferences> {
  const response = await apiClient.put<ApiSuccess<AlertPreferences>>("/notifications/preferences", { items });
  return response.data.data;
}

export async function resetMyAlertSettings(): Promise<AlertPreferences> {
  const response = await apiClient.delete<ApiSuccess<AlertPreferences>>("/notifications/preferences");
  return response.data.data;
}

export interface RegisteredPhone {
  id: string;
  platform: "android" | "ios";
  appVersion: string | null;
  deviceName: string | null;
  lastSeenAt: string;
  lastPushAt: string | null;
  lastError: string | null;
  registeredAt: string;
}

export async function listMyPhones(): Promise<RegisteredPhone[]> {
  const response = await apiClient.get<ApiSuccess<RegisteredPhone[]>>("/notifications/devices");
  return response.data.data;
}

export async function removeMyPhone(id: string): Promise<void> {
  await apiClient.delete(`/notifications/devices/by-id/${id}`);
}

// ---------------- Admin: Settings -> Alert management ----------------

export interface AlertTypeSetting {
  type: string;
  category: NotificationCategory;
  label: string;
  description: string;
  priority: "normal" | "high";
  /** false = nobody gets it. */
  enabled: boolean;
  /** true = everyone gets it, can't be turned off. */
  mandatory: boolean;
  updatedAt: string | null;
  updatedByName: string | null;
}

export interface AlertManagement {
  categories: { key: NotificationCategory; label: string }[];
  types: AlertTypeSetting[];
  levels: { id: string; name: string; people: number; customisedAlerts: number }[];
}

export interface LevelAlertDefaults {
  levelId: string;
  items: { type: string; inApp: boolean; push: boolean; isCustom: boolean }[];
}

export async function getAlertManagement(): Promise<AlertManagement> {
  const response = await apiClient.get<ApiSuccess<AlertManagement>>("/notification-settings");
  return response.data.data;
}

export async function updateAlertType(type: string, changes: { enabled?: boolean; mandatory?: boolean }): Promise<AlertTypeSetting> {
  const response = await apiClient.patch<ApiSuccess<AlertTypeSetting>>(`/notification-settings/types/${type}`, changes);
  return response.data.data;
}

export async function getLevelAlertDefaults(levelId: string): Promise<LevelAlertDefaults> {
  const response = await apiClient.get<ApiSuccess<LevelAlertDefaults>>(`/notification-settings/levels/${levelId}`);
  return response.data.data;
}

export async function updateLevelAlertDefaults(
  levelId: string,
  items: { type: string; inApp: boolean; push: boolean }[]
): Promise<LevelAlertDefaults> {
  const response = await apiClient.put<ApiSuccess<LevelAlertDefaults>>(`/notification-settings/levels/${levelId}`, { items });
  return response.data.data;
}
