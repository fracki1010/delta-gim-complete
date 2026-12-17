import { describe, expect, it } from 'vitest';

/**
 * Loads the real `web-push` package (no mock). The production image runs the
 * compiled ESM build, where a default import breaks at boot; this guards that.
 */
describe('web-push module shape', () => {
  it('exposes the named functions the push service imports', async () => {
    const mod = await import('web-push');

    expect(typeof mod.setVapidDetails).toBe('function');
    expect(typeof mod.sendNotification).toBe('function');
  });
});
