/**
 * Raw brand design tokens — the single source of truth for the MUI theme.
 * Values mirror the reference dark surface + orange accent design.
 */
export const brandTokens = {
  color: {
    // Dark surface hierarchy (Material-3 style roles).
    surface: '#111316',
    surfaceContainerLowest: '#0c0e11',
    surfaceContainerLow: '#1a1c1f',
    surfaceContainer: '#1e2023',
    surfaceContainerHigh: '#282a2d',
    surfaceContainerHighest: '#333538',
    // Warm auth-shell surfaces: the gym at dawn, not a cold app chrome.
    surfaceWarm: '#15100b',
    surfaceWarmRaised: '#1f1811',
    outlineWarm: '#3a2b1f',
    // Content colors.
    onSurface: '#e2e2e6',
    onSurfaceVariant: '#c4c9ac',
    outline: '#8e9379',
    outlineVariant: '#444933',
    // Accents.
    primaryContainer: '#FF6B00',
    onPrimary: '#0C0E11',
    secondaryContainer: '#ff5708',
    tertiaryContainer: '#66ff8e',
    error: '#ffb4ab',
  },
  font: {
    headline: '"Space Grotesk", system-ui, -apple-system, sans-serif',
    body: '"Lexend", system-ui, -apple-system, sans-serif',
    icon: '"Material Symbols Outlined"',
  },
  // Motion stays short and consistent: one ease, three durations, and a capped
  // stagger so a long agenda settles instead of rippling forever.
  motion: {
    duration: {
      fast: '120ms',
      base: '200ms',
      slow: '320ms',
    },
    easing: {
      standard: 'cubic-bezier(0.2, 0, 0, 1)',
    },
    stagger: {
      stepMs: 30,
      maxItems: 8,
    },
  },
} as const;

export type BrandTokens = typeof brandTokens;
