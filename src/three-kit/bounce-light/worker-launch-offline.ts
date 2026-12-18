import { default as BounceWorker } from './worker.ts?worker&inline';

export function launchBounceWorker(): Worker {
  return new BounceWorker();
}
