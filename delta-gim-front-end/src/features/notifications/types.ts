/** Events the backend reports through the in-app inbox. */
export type NotificationType =
  | 'waitlist_promoted'
  | 'session_cancelled'
  | 'session_updated'
  | 'session_available'
  | 'removed_from_session'
  | 'pass_granted';

/** One inbox entry. Instants are ISO-8601 strings. */
export interface AppNotification {
  id: string;
  type: NotificationType;
  title: string;
  body: string;
  data: Record<string, unknown>;
  /** `null` while unread. */
  readAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/** The inbox payload: the member's newest notifications plus the badge total. */
export interface NotificationsResult {
  notifications: AppNotification[];
  unreadCount: number;
}
