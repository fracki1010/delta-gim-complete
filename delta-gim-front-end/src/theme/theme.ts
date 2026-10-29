import { createTheme } from '@mui/material/styles';
import { brandTokens } from './tokens';

// MUI v9 only types `colorSchemes` / `theme.vars` when `CssThemeVariables` is
// augmented with `enabled: true`. Expose the raw brand tokens on the theme too
// so feature code can read values (surface containers, tertiary accent, icon
// font) that have no first-class MUI palette slot. Augment `Theme` and
// `ThemeOptions` for the custom `tokens` key.
declare module '@mui/material/styles' {
  interface CssThemeVariables {
    enabled: true;
  }

  interface Theme {
    tokens: typeof brandTokens;
  }
  interface ThemeOptions {
    tokens?: typeof brandTokens;
  }
}

const { color, font } = brandTokens;

/**
 * Phones and installed PWAs are driven by a thumb, not a pointer: every control
 * keeps a 44px target there. Desktop keeps its denser default metrics.
 */
const TOUCH_TARGET_QUERY = '@media (max-width: 599.95px)';

/**
 * Application theme. `cssVariables: true` turns every token into a `--mui-*`
 * CSS variable (`theme.vars`) and `colorSchemes.dark` is the default scheme.
 */
export const theme = createTheme({
  cssVariables: true,
  defaultColorScheme: 'dark',
  colorSchemes: {
    dark: {
      palette: {
        primary: { main: color.primaryContainer, contrastText: color.onPrimary },
        secondary: { main: color.secondaryContainer, contrastText: color.onPrimary },
        error: { main: color.error, contrastText: color.onPrimary },
        background: { default: color.surface, paper: color.surfaceContainer },
        text: { primary: color.onSurface, secondary: color.onSurfaceVariant },
        divider: color.outlineVariant,
      },
    },
  },
  shape: { borderRadius: 12 },
  components: {
    // Surfaces stay flat and quiet: a hairline border reads better than a
    // shadow on the dark palette, and radius follows the theme scale.
    MuiCard: {
      defaultProps: { elevation: 0 },
      styleOverrides: {
        root: {
          backgroundImage: 'none',
          border: `1px solid ${color.outlineVariant}`,
          borderRadius: 24,
        },
      },
    },
    // Touch targets: 44px is the comfortable tap floor on phones.
    MuiButton: {
      styleOverrides: {
        root: { [TOUCH_TARGET_QUERY]: { minHeight: 44 } },
      },
    },
    MuiIconButton: {
      styleOverrides: {
        root: { [TOUCH_TARGET_QUERY]: { minWidth: 44, minHeight: 44 } },
      },
    },
    MuiToggleButton: {
      styleOverrides: {
        root: { [TOUCH_TARGET_QUERY]: { minHeight: 44 } },
      },
    },
  },
  typography: {
    fontFamily: font.body,
    h1: { fontFamily: font.headline, fontWeight: 600 },
    h2: { fontFamily: font.headline, fontWeight: 600 },
    h3: { fontFamily: font.headline, fontWeight: 600 },
    h4: { fontFamily: font.headline, fontWeight: 600 },
    h5: { fontFamily: font.headline, fontWeight: 600 },
    h6: { fontFamily: font.headline, fontWeight: 600 },
    subtitle1: { fontFamily: font.headline },
    subtitle2: { fontFamily: font.headline },
    button: { fontFamily: font.headline, textTransform: 'none' },
    body1: { fontFamily: font.body },
    body2: { fontFamily: font.body },
  },
  tokens: brandTokens,
});
