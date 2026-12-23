export function launchGateWorker(): Worker {
  return new Worker(new URL('./gate-worker.ts', import.meta.url), { type: 'module' });
}
