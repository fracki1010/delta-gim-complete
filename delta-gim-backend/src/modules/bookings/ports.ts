/**
 * Outbound seams for behaviour that is intentionally out of scope in v1.
 *
 * Bookings are capacity-only: no pass or credit is read or consumed. Waitlist
 * promotion is real, but delivering the notification is not. Both defaults are
 * no-ops so later slices can inject real adapters without touching the domain
 * services.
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

export interface EntitlementPort {
  assertCanBook(...args: unknown[]): Promise<void>;
  consume(...args: unknown[]): Promise<void>;
  refund(...args: unknown[]): Promise<void>;
}

export const noopNotificationPort: NotificationPort = {
  async waitlistPromoted() {
    // Delivery is out of scope; promotion must never depend on it.
  },
};

export const noopEntitlementPort: EntitlementPort = {
  async assertCanBook() {
    // Passes are out of scope; capacity is the only gate.
  },
  async consume() {
    // Passes are out of scope; nothing is consumed.
  },
  async refund() {
    // Passes are out of scope; nothing is refunded.
  },
};
