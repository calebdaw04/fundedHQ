import type { NotificationType } from "./rules";

export interface AppNotification {
  id: string;
  type: NotificationType | string;
  title: string;
  body: string;
  accountId: string | null;
  read: boolean;
  createdAt: string;
}

export interface NotificationPrefs {
  inApp: boolean;
  email: boolean;
  /** Per-type switches; missing = on. */
  types: Record<string, boolean>;
}
