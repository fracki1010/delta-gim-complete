/** Inclusive/exclusive window the overview was computed for; ISO-8601 instants. */
export interface AnalyticsRange {
  from: string;
  to: string;
}

/** Booking counts for every booking whose session starts inside the window. */
export interface AnalyticsBookings {
  total: number;
  cancelled: number;
  attended: number;
  noShow: number;
}

/** Seat supply and live demand of the in-window, non-cancelled sessions. */
export interface AnalyticsCapacity {
  totalSeats: number;
  bookedSeats: number;
  occupancyRate: number;
}

export interface AnalyticsMembers {
  active: number;
  total: number;
}

export interface AnalyticsCredits {
  granted: number;
  consumed: number;
}

/** One activity ranked by live bookings in the window. */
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
  range: AnalyticsRange;
  bookings: AnalyticsBookings;
  capacity: AnalyticsCapacity;
  attendanceRate: number;
  members: AnalyticsMembers;
  credits: AnalyticsCredits;
  topActivities: TopActivityMetric[];
  upcoming: UpcomingSessionMetric[];
}

/** Range shortcuts offered by the dashboard. */
export type AnalyticsPreset = 'last7' | 'last30' | 'month';
