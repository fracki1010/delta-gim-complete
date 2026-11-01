import { useEffect } from 'react';

/** Id of the static boot splash rendered by `index.html` before React boots. */
export const SPLASH_ID = 'app-splash';

/** Slightly longer than the 250ms opacity transition in the inline boot styles. */
export const SPLASH_HIDE_DELAY_MS = 300;

/**
 * Dismisses the static boot splash after the app's first commit. The node lives
 * in `index.html`, outside the React root, so this effect owns its lifecycle:
 * fade it out and then remove it from the DOM.
 *
 * It is a no-op when the node is absent (tests, hot reload, or a remount), and
 * the hidden state is pointer-transparent so it never blocks interaction once
 * the app has painted.
 */
export function SplashGate() {
  useEffect(() => {
    const splash = document.getElementById(SPLASH_ID);
    if (!splash) return;

    splash.classList.add('is-hidden');
    const removal = window.setTimeout(() => splash.remove(), SPLASH_HIDE_DELAY_MS);

    return () => window.clearTimeout(removal);
  }, []);

  return null;
}
