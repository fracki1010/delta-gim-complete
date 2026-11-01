import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SPLASH_HIDE_DELAY_MS, SplashGate } from '../src/app/SplashGate';

function mountSplash(): HTMLElement {
  const splash = document.createElement('div');
  splash.id = 'app-splash';
  document.body.appendChild(splash);
  return splash;
}

describe('SplashGate', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    document.getElementById('app-splash')?.remove();
  });

  it('fades the boot splash out and removes it after the transition', () => {
    const splash = mountSplash();

    render(<SplashGate />);

    expect(splash).toHaveClass('is-hidden');

    act(() => {
      vi.advanceTimersByTime(SPLASH_HIDE_DELAY_MS);
    });

    expect(document.getElementById('app-splash')).toBeNull();
  });

  it('is a no-op when no splash node is rendered', () => {
    expect(() => render(<SplashGate />)).not.toThrow();
    expect(document.getElementById('app-splash')).toBeNull();
  });
});
