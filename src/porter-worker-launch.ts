export function launchPorterWorker(): Worker {
  return new Worker(new URL('./porter-worker.ts', import.meta.url), { type: 'module' });
}
