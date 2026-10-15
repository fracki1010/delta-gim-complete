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
} as const;
