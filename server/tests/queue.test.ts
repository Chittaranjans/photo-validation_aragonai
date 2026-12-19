import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { silentLogger } from '../src/lib/logger.js';
import { SequentialImageQueue } from '../src/services/uploadQueue.js';

const tick = (ms = 5) => new Promise((resolve) => setTimeout(resolve, ms));

describe('SequentialImageQueue', () => {
  it('processes items strictly one at a time, in FIFO order', async () => {
    const events: string[] = [];
    let active = 0;
    let maxActive = 0;

    const queue = new SequentialImageQueue(async (id) => {
      active += 1;
      maxActive = Math.max(maxActive, active);
      events.push(`start:${id}`);
      await tick(5);
      events.push(`end:${id}`);
      active -= 1;
    }, silentLogger);

    queue.enqueue(['a', 'b']);
    queue.enqueue(['c']);
    await queue.onIdle();

    assert.equal(maxActive, 1);
    assert.deepEqual(events, ['start:a', 'end:a', 'start:b', 'end:b', 'start:c', 'end:c']);
    assert.equal(queue.pendingCount, 0);
  });

  it('keeps draining when a handler throws', async () => {
    const processed: string[] = [];
    const queue = new SequentialImageQueue(async (id) => {
      processed.push(id);
      if (id === 'bad') throw new Error('boom');
    }, silentLogger);

    queue.enqueue(['bad', 'good']);
    await queue.onIdle();
    assert.deepEqual(processed, ['bad', 'good']);
  });

  it('resolves onIdle immediately when nothing is queued', async () => {
    const queue = new SequentialImageQueue(async () => {}, silentLogger);
    await queue.onIdle();
  });

  it('picks up work enqueued while draining', async () => {
    const processed: string[] = [];
    const queue = new SequentialImageQueue(async (id) => {
      await tick(2);
      processed.push(id);
      if (id === 'a') queue.enqueue(['c']);
    }, silentLogger);

    queue.enqueue(['a', 'b']);
    await queue.onIdle();
    assert.deepEqual(processed, ['a', 'b', 'c']);
  });
});
