import { z } from 'zod';

const INSTANT_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/;

function isInstant(value: string): boolean {
  return INSTANT_PATTERN.test(value) && !Number.isNaN(Date.parse(value));
}

const isoInstant = z
  .string()
  .refine(isInstant, 'debe ser un instante ISO-8601 con zona horaria explícita')
  .transform((value) => new Date(value));

/**
 * Optional window for the overview. Both bounds default to the last 30 days and
 * the service enforces `from < to` plus the 366-day ceiling.
 */
export const analyticsOverviewQuery = z.object({
  from: isoInstant.optional(),
  to: isoInstant.optional(),
});

export type AnalyticsOverviewQuery = z.infer<typeof analyticsOverviewQuery>;

/** Booking counts for every booking whose session starts inside the window. */
export interface BookingMetrics {
  total: number;
  cancelled: number;
  attended: number;
  noShow: number;
}

/** Seat supply and live demand of the in-window, non-cancelled sessions. */
export interface CapacityMetrics {
  totalSeats: number;
  bookedSeats: number;
  occupancyRate: number;
}

export interface MemberMetrics {
  active: number;
  total: number;
  /** Members created inside the requested window. */
  new: number;
}

export interface CreditMetrics {
  granted: number;
  consumed: number;
}

/** Credit-package sales split by payment channel. */
export interface RevenueMethodTotals {
  cash: number;
  card: number;
  transfer: number;
}

/**
 * Money collected inside the window: credit-package sales plus the manual
 * cash-book movements. `net = salesAmount + income - expense`.
 */
export interface RevenueMetrics {
  /** Number of credit-package sales. */
  salesCount: number;
  /** Sum of the credit-package sales. */
  salesAmount: number;
  /** Sales split by payment channel. */
  byMethod: RevenueMethodTotals;
  /** Sum of the manual income movements. */
  income: number;
  /** Sum of the manual expense movements. */
  expense: number;
  /** `salesAmount + income - expense`. */
  net: number;
}

/** One activity ranked by non-cancelled bookings in the window. */
export interface TopActivityMetric {
  activityId: string;
  name: string;
  bookings: number;
}

/** The next scheduled occurrence, independent of the requested window. */
export interface UpcomingSessionMetric {
  sessionId: string;
  activityName: string;
  startsAt: string;
  bookedCount: number;
  capacity: number;
  occupancyRate: number;
}

/** Aggregate response of `GET /api/analytics/overview`. */
export interface AnalyticsOverview {
  range: { from: string; to: string };
  bookings: BookingMetrics;
  capacity: CapacityMetrics;
  attendanceRate: number;
  members: MemberMetrics;
  credits: CreditMetrics;
  revenue: RevenueMetrics;
  topActivities: TopActivityMetric[];
  upcoming: UpcomingSessionMetric[];
}
