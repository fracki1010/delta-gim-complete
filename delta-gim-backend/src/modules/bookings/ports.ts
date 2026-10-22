/**
 * Outbound seam for behaviour that is intentionally out of scope in v1.
 *
 * Waitlist promotion is real, but delivering the notification is not. The
 * default is a no-op so later slices can inject a real adapter without touching
 * the domain services.
 */
export interface PromotionNotification {
  tenantId: string;
  sessionId: string;
  userId: string;
  bookingId: string;
}

export interface NotificationPort {
  waitlistPromoted(payload: PromotionNotification): Promise<void>;
}

export const noopNotificationPort: NotificationPort = {
  async waitlistPromoted() {
    // Delivery is out of scope; promotion must never depend on it.
  },
};
