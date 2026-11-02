import { readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Material Symbols ligatures stopped rendering in Safari while the font was
 * loaded from Google Fonts. The app now ships the woff2 itself, so these
 * assertions lock in the self-hosted contract: the local @font-face, the asset
 * on disk, PWA precaching, and the absence of the third-party stylesheet.
 */
const root = process.cwd();
const html = readFileSync(resolve(root, 'index.html'), 'utf8');
const globalCss = readFileSync(resolve(root, 'src/styles/global.css'), 'utf8');
const viteConfig = readFileSync(resolve(root, 'vite.config.ts'), 'utf8');
const fontPath = resolve(root, 'public/fonts/material-symbols-outlined.woff2');

describe('self-hosted Material Symbols', () => {
  it('ships the icon font as a local woff2 asset', () => {
    const stats = statSync(fontPath);
    const header = readFileSync(fontPath).subarray(0, 4).toString('ascii');

    expect(stats.isFile()).toBe(true);
    expect(stats.size).toBeGreaterThan(0);
    expect(header).toBe('wOF2');
  });

  it('declares the font face against the local asset', () => {
    expect(globalCss).toMatch(
      /@font-face\s*{[^}]*font-family:\s*'Material Symbols Outlined';[^}]*src:\s*url\('\/fonts\/material-symbols-outlined\.woff2'\)\s*format\('woff2'\);/,
    );
    expect(globalCss).toMatch(/@font-face\s*{[^}]*font-display:\s*block;[^}]*}/);
    // Ligature rendering depends on the feature flag staying on the class.
    expect(globalCss).toMatch(
      /\.material-symbols-outlined\s*{[^}]*font-feature-settings:\s*'liga';/,
    );
  });

  it('no longer links the Google Fonts icon stylesheet', () => {
    expect(html).not.toContain('Material+Symbols+Outlined');
    expect(html).not.toContain('family=Material+Symbols');
  });

  it('precaches the font through the PWA build', () => {
    expect(viteConfig).toMatch(/globPatterns:\s*\[[^\]]*woff2[^\]]*\]/);
  });
});
