import { default as GateWorker } from './gate-worker.ts?worker&inline';

export function launchGateWorker(): Worker {
  return new GateWorker();
}
