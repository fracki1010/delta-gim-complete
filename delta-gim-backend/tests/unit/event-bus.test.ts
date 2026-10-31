import { describe, expect, it, vi } from 'vitest';

import { createEventBus } from '../../src/live/event-bus.js';

describe('tenant-scoped event bus', () => {
  it('delivers only to subscribers of the matching tenant', () => {
    const bus = createEventBus();
    const tenantA = vi.fn();
    const tenantB = vi.fn();
    bus.subscribe('tenant-a', tenantA);
    bus.subscribe('tenant-b', tenantB);

    bus.publish('tenant-a', ['agenda', 'bookings']);

    expect(tenantA).toHaveBeenCalledTimes(1);
    expect(tenantA).toHaveBeenCalledWith(['agenda', 'bookings']);
    expect(tenantB).not.toHaveBeenCalled();
  });

  it('fans out one publish to every subscriber of the same tenant', () => {
    const bus = createEventBus();
    const first = vi.fn();
    const second = vi.fn();
    bus.subscribe('tenant-a', first);
    bus.subscribe('tenant-a', second);

    bus.publish('tenant-a', ['sessions']);

    expect(first).toHaveBeenCalledWith(['sessions']);
    expect(second).toHaveBeenCalledWith(['sessions']);
  });

  it('stops delivering after unsubscribe and tolerates a repeated unsubscribe', () => {
    const bus = createEventBus();
    const listener = vi.fn();
    const unsubscribe = bus.subscribe('tenant-a', listener);

    bus.publish('tenant-a', ['passes']);
    unsubscribe();
    unsubscribe();
    bus.publish('tenant-a', ['passes']);

    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledWith(['passes']);
  });

  it('does not emit when the topic list is empty', () => {
    const bus = createEventBus();
    const listener = vi.fn();
    bus.subscribe('tenant-a', listener);

    bus.publish('tenant-a', []);

    expect(listener).not.toHaveBeenCalled();
  });
});
