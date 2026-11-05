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

/** A staff member removed a booking; the member keeps the refunded credits. */
export interface RemovedFromSessionNotification {
  tenantId: string;
  sessionId: string;
  userId: string;
  bookingId: string;
  /** Credits returned to the member's pass; `0` when no credit was consumed. */
  credits: number;
}

/** A cancelled occurrence was regenerated; its former members may book again. */
export interface SessionAvailableAgainNotification {
  tenantId: string;
  sessionId: string;
  userId: string;
}

export interface NotificationPort {
  waitlistPromoted(payload: PromotionNotification): Promise<void>;
  memberRemoved(payload: RemovedFromSessionNotification): Promise<void>;
  sessionAvailableAgain(payload: SessionAvailableAgainNotification): Promise<void>;
}

export const noopNotificationPort: NotificationPort = {
  async waitlistPromoted() {
    // Delivery is out of scope; promotion must never depend on it.
  },
  async memberRemoved() {
    // Delivery is out of scope; removal must never depend on it.
  },
  async sessionAvailableAgain() {
    // Delivery is out of scope; regeneration must never depend on it.
  },
};
