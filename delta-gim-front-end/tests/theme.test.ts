import { describe, expect, it } from 'vitest';
import { theme } from '../src/theme/theme';
import { brandTokens } from '../src/theme/tokens';

describe('theme tokens', () => {
  it('resolves the primary accent to #FF6B00 in the dark color scheme', () => {
    expect(theme.colorSchemes.dark?.palette.primary.main).toBe('#FF6B00');
  });

  it('exposes the primary accent as a CSS variable through theme.vars', () => {
    const primaryVar = theme.vars.palette.primary.main;
    expect(primaryVar).toContain('var(--mui-palette-primary-main');
    expect(primaryVar).toContain('#FF6B00');
  });

  it('uses the dark surface as the default background', () => {
    expect(theme.colorSchemes.dark?.palette.background.default).toBe('#111316');
  });

  it('resolves headings to Space Grotesk and body text to Lexend', () => {
    expect(theme.typography.h1.fontFamily).toContain('Space Grotesk');
    expect(theme.typography.body1.fontFamily).toContain('Lexend');
  });

  it('carries the raw brand tokens on the theme', () => {
    expect(theme.tokens).toStrictEqual(brandTokens);
  });

  it('exposes the shared motion tokens', () => {
    expect(theme.tokens.motion).toStrictEqual(brandTokens.motion);
    expect(brandTokens.motion.duration.fast).toBe('120ms');
    expect(brandTokens.motion.duration.base).toBe('200ms');
    expect(brandTokens.motion.duration.slow).toBe('320ms');
    expect(brandTokens.motion.easing.standard).toBe('cubic-bezier(0.2, 0, 0, 1)');
  });

  it('gives controls a press feedback with a reduced-motion escape hatch', () => {
    const root = theme.components?.MuiButtonBase?.styleOverrides?.root as
      Record<string, unknown> | undefined;

    expect(root?.['&:active:not(.Mui-disabled):not(.MuiCardActionArea-root)']).toEqual({
      transform: 'scale(0.97)',
    });
    expect(root?.['@media (prefers-reduced-motion: reduce)']).toEqual({
      transition: 'none',
      '&:active': { transform: 'none' },
    });
  });

  it('lifts only interactive cards, and only where hover exists', () => {
    const root = theme.components?.MuiCard?.styleOverrides?.root as
      Record<string, unknown> | undefined;
    const hover = root?.['@media (hover: hover)'] as Record<string, unknown> | undefined;

    expect(hover?.['&:has(.MuiCardActionArea-root:not(.Mui-disabled)):hover']).toMatchObject({
      transform: 'translateY(-2px)',
    });
    expect(root?.['&:hover']).toBeUndefined();
  });

  it('keeps 44px touch targets on phone widths', () => {
    const phoneRules = (component: 'MuiButton' | 'MuiIconButton' | 'MuiToggleButton') => {
      const root = theme.components?.[component]?.styleOverrides?.root as
        Record<string, { minHeight?: number; minWidth?: number }> | undefined;
      return root?.['@media (max-width: 599.95px)'];
    };

    expect(phoneRules('MuiButton')?.minHeight).toBe(44);
    expect(phoneRules('MuiIconButton')?.minHeight).toBe(44);
    expect(phoneRules('MuiIconButton')?.minWidth).toBe(44);
    expect(phoneRules('MuiToggleButton')?.minHeight).toBe(44);
  });
});
