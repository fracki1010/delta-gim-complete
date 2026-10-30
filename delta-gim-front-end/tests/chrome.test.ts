import { describe, expect, it } from 'vitest';
import { BOTTOM_NAV_HEIGHT, chromeSurface } from '../src/theme/chrome';
import { theme } from '../src/theme/theme';

describe('chrome surface', () => {
  it('renders a translucent dark panel with a backdrop blur', () => {
    const surface = chromeSurface(theme);

    expect(surface.backgroundImage).toBe('none');
    expect(surface.backdropFilter).toBe('blur(16px)');
    expect(surface.WebkitBackdropFilter).toBe('blur(16px)');
    // The translucent brand surface keeps the 72% alpha of the darkest panel.
    expect(String(surface.bgcolor)).toContain('0.72');
  });

  it('reserves a fixed slot for the member bottom navigation', () => {
    expect(BOTTOM_NAV_HEIGHT).toBe(80);
  });

  it('flattens cards to a hairline border in the theme', () => {
    expect(theme.components?.MuiCard?.defaultProps?.elevation).toBe(0);
  });
});
