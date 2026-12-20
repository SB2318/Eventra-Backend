import { describe, expect, it, vi } from 'vitest';
import { createGracefulShutdown } from '../../src/lifecycle/shutdown.js';

describe('Unit: Graceful Shutdown', () => {
  it('closes resources in order and is idempotent across repeated calls', async () => {
    const order: string[] = [];
    const closeA = vi.fn(async () => {
      order.push('a');
    });
    const closeB = vi.fn(async () => {
      order.push('b');
    });

    const shutdown = createGracefulShutdown(
      [
        { name: 'a', close: closeA },
        { name: 'b', close: closeB },
      ],
      1000
    );

    await Promise.all([shutdown(), shutdown(), shutdown()]);

    expect(closeA).toHaveBeenCalledTimes(1);
    expect(closeB).toHaveBeenCalledTimes(1);
    expect(order).toEqual(['a', 'b']);
  });
});
