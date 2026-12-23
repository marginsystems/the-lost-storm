import { createGateLive } from './live.ts';
import type { GateLive } from './live.ts';
import type { GateBeat, GateMessage } from './orders.ts';

const live: GateLive = createGateLive({
  say: (beat: GateBeat): void => self.postMessage(beat, {}),
  nextFrame: (draw: (at: number) => void): void => void self.requestAnimationFrame(draw),
});

self.addEventListener('message', (event: MessageEvent<GateMessage>): void => live.hear(event.data));
