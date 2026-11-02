import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * The boot splash lives inline in `index.html` so it can paint before the React
 * bundle loads. These assertions protect the contract that `SplashGate` relies
 * on: the node id, the fade state, the reduced-motion escape hatch, and the
 * inline fallback that removes the splash if the app never mounts.
 */
const html = readFileSync(resolve(process.cwd(), 'index.html'), 'utf8');

describe('boot splash markup', () => {
  it('announces itself and renders the brand mark', () => {
    expect(html).toContain('id="app-splash"');
    expect(html).toContain('role="status"');
    expect(html).toContain('aria-label="Cargando DELTA GIM"');
    expect(html).toContain('/logo-delta.svg');
  });

  it('fades out without trapping pointer input', () => {
    expect(html).toMatch(/#app-splash\.is-hidden\s*{[^}]*opacity:\s*0;/);
    expect(html).toMatch(/#app-splash\.is-hidden\s*{[^}]*pointer-events:\s*none;/);
  });

  it('falls back to a static splash when motion is reduced', () => {
    const reducedMotion = html.slice(html.indexOf('prefers-reduced-motion: reduce'));

    expect(reducedMotion).toMatch(/\.app-splash__logo\s*{[^}]*animation:\s*none;/);
    expect(reducedMotion).toMatch(/\.app-splash__shine\s*{[^}]*display:\s*none;/);
    expect(reducedMotion).toMatch(/\.app-splash__glow\s*{[^}]*animation:\s*none;/);
  });

  it('removes the splash if the app never mounts', () => {
    expect(html).toContain('}, 8000);');
  });

  it('keeps the splash stylesheets inline', () => {
    const styleTags = html.match(/<style>[\s\S]*?<\/style>/g) ?? [];

    expect(styleTags).toHaveLength(1);
    expect(styleTags[0]).toContain('@keyframes app-splash-reveal');
    expect(html).not.toMatch(/href="[^"]*splash[^"]*\.css"/);
  });
});
