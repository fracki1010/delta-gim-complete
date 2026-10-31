const root = ['delta-gim'] as const;

/**
 * Centralized TanStack Query key factory. Feature code MUST build query keys
 * from here instead of inlining string literals, so cache invalidation stays
 * predictable across the app.
 */
export const queryKeys = {
  all: root,
  health: () => [...root, 'health'] as const,
  auth: {
    all: () => [...root, 'auth'] as const,
    current: () => [...root, 'auth', 'current'] as const,
  },
  activities: {
    all: () => [...root, 'activities'] as const,
    /** Staff catalog list; `includeInactive` changes the payload. */
    list: (includeInactive: boolean) => [...root, 'activities', 'list', includeInactive] as const,
    /** Prefix for invalidating every cached activity schedule at once. */
    scheduleAll: () => [...root, 'activities', 'schedule'] as const,
    /** Upcoming sessions for one activity; `days` changes the horizon. */
    schedule: (id: string, days: number) => [...root, 'activities', 'schedule', id, days] as const,
  },
  sessions: {
    all: () => [...root, 'sessions'] as const,
    /** Prefix for invalidating every cached agenda week at once. */
    agendaAll: () => [...root, 'sessions', 'agenda'] as const,
    agenda: (
      from: string,
      to: string,
      filters: {
        readonly activityId?: string | null;
        readonly coachId?: string | null;
        readonly includeCancelled?: boolean;
      } = {},
    ) =>
      [
        ...root,
        'sessions',
        'agenda',
        from,
        to,
        filters.activityId ?? null,
        filters.coachId ?? null,
        filters.includeCancelled ?? false,
      ] as const,
    /** One occurrence, keyed for edit flows that need a fresh copy. */
    detail: (id: string) => [...root, 'sessions', 'detail', id] as const,
    /** Active recurrence rules of the tenant (admin console). */
    rules: () => [...root, 'sessions', 'rules'] as const,
  },
  bookings: {
    all: () => [...root, 'bookings'] as const,
    mineAll: () => [...root, 'bookings', 'me'] as const,
    mine: () => [...root, 'bookings', 'me'] as const,
    /** Prefix for invalidating every cached staff roster at once. */
    rosterAll: () => [...root, 'bookings', 'session'] as const,
    roster: (sessionId: string) => [...root, 'bookings', 'session', sessionId] as const,
  },
  waitlist: {
    all: () => [...root, 'waitlist'] as const,
    mine: () => [...root, 'waitlist', 'me'] as const,
    /** Prefix for invalidating every cached staff waitlist at once. */
    rosterAll: () => [...root, 'waitlist', 'session'] as const,
    roster: (sessionId: string) => [...root, 'waitlist', 'session', sessionId] as const,
  },
  users: {
    all: () => [...root, 'users'] as const,
    list: (filters: {
      readonly search?: string;
      readonly roles?: readonly string[];
      readonly limit?: number;
      readonly page?: number;
    }) => [...root, 'users', 'list', filters] as const,
    /** One member's full directory row. */
    detail: (id: string) => [...root, 'users', 'detail', id] as const,
    /** One member's fee-payment history. */
    payments: (id: string) => [...root, 'users', 'payments', id] as const,
    /** The signed-in actor's own QR identity token. */
    myQr: () => [...root, 'users', 'me', 'qr'] as const,
  },
  memberships: {
    all: () => [...root, 'memberships'] as const,
    /** The signed-in member's own periods plus the active plan. */
    mine: () => [...root, 'memberships', 'me'] as const,
    /** Staff view of one member's period history. */
    user: (userId: string) => [...root, 'memberships', 'user', userId] as const,
  },
  invitations: {
    all: () => [...root, 'invitations'] as const,
  },
  notifications: {
    all: () => [...root, 'notifications'] as const,
    /** The signed-in member's inbox plus unread count. */
    mine: () => [...root, 'notifications', 'me'] as const,
  },
  passes: {
    all: () => [...root, 'passes'] as const,
    /** The signed-in member's own passes and balance. */
    mine: () => [...root, 'passes', 'me'] as const,
    /** The signed-in member's credit movement timeline. */
    history: () => [...root, 'passes', 'me', 'history'] as const,
    /** Staff view of one member's passes. */
    user: (userId: string) => [...root, 'passes', 'user', userId] as const,
    /** Staff view of one member's credit movement timeline. */
    userHistory: (userId: string) => [...root, 'passes', 'user', userId, 'history'] as const,
  },
  analytics: {
    all: () => [...root, 'analytics'] as const,
    /** Admin metrics for one window; both bounds change the payload. */
    overview: (from: string, to: string) => [...root, 'analytics', 'overview', from, to] as const,
  },
  cash: {
    all: () => [...root, 'cash'] as const,
    /** Admin cash register for one `[from, to)` window. */
    register: (from: string, to: string) => [...root, 'cash', 'register', from, to] as const,
  },
  settings: {
    all: () => [...root, 'settings'] as const,
    /** The tenant's support contact details. */
    detail: () => [...root, 'settings', 'detail'] as const,
  },
} as const;
