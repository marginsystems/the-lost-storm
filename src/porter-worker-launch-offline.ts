import { default as PorterWorker } from './porter-worker.ts?worker&inline';

export function launchPorterWorker(): Worker {
  return new PorterWorker();
}
