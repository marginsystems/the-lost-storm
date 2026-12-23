import type { GateWindowName } from './frame.ts';
import { launchGateWorker } from './gate-worker-launch.ts';
import type { GateSize, GateWire } from './host.ts';
import type { GateMessage, GateOrder } from './orders.ts';
import { gateUrls } from './pictures.ts';

export const GATE_WIRE = { canvasClass: 'gate-live' } as const;

export function openGateWire(root: HTMLElement, plate: GateWindowName, size: GateSize): GateWire | null {
  const canvas: HTMLCanvasElement = document.createElement('canvas');
  if (typeof canvas.transferControlToOffscreen !== 'function') return null;
  const worker: Worker = launchGateWorker();
  const post = (message: GateMessage, moved: readonly Transferable[]): void => worker.postMessage(message, [...moved]);
  canvas.className = GATE_WIRE.canvasClass;
  root.prepend(canvas);
  const surface: OffscreenCanvas = canvas.transferControlToOffscreen();
  post({ kind: 'start', canvas: surface, ...size, plate, urls: gateUrls(plate) }, [surface]);
  return {
    send: (order: GateOrder): void => post(order, []),
    listen(heard: (said: unknown) => void, broke: () => void): void {
      worker.addEventListener('message', (event: MessageEvent<unknown>): void => heard(event.data));
      worker.addEventListener('error', broke);
    },
    close(): void {
      worker.terminate();
      canvas.remove();
    },
  };
}
