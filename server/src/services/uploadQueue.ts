import type { Logger } from '../lib/logger.js';

/**
 * In-process sequential work queue.
 *
 * Image validation is CPU-bound (sharp + TensorFlow.js), so processing runs
 * strictly one image at a time per API process. This bounds memory/CPU usage
 * and makes duplicate detection deterministic: an image accepted earlier is
 * already persisted before the next one is hashed.
 */
export class SequentialImageQueue {
  private readonly ids: string[] = [];
  private draining = false;
  private readonly idleWaiters: Array<() => void> = [];

  constructor(
    private readonly handle: (imageId: string) => Promise<void>,
    private readonly logger: Logger,
  ) {}

  enqueue(imageIds: string[]): void {
    if (imageIds.length === 0) return;
    this.ids.push(...imageIds);
    void this.drain();
  }

  /** Resolves once nothing is queued or in flight (used by tests and graceful shutdown). */
  onIdle(): Promise<void> {
    if (!this.draining && this.ids.length === 0) return Promise.resolve();
    return new Promise((resolve) => this.idleWaiters.push(resolve));
  }

  get pendingCount(): number {
    return this.ids.length;
  }

  private async drain(): Promise<void> {
    if (this.draining) return;
    this.draining = true;
    try {
      for (let next = this.ids.shift(); next !== undefined; next = this.ids.shift()) {
        try {
          await this.handle(next);
        } catch (error) {
          this.logger.error(`Queue handler threw for image ${next}`, error);
        }
      }
    } finally {
      this.draining = false;
      for (const resolve of this.idleWaiters.splice(0)) resolve();
    }
  }
}
