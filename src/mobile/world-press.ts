import type { World } from '../../sim/world/types.ts';
import type { Input } from '../input.ts';
import { isTap, TOUCH } from './touch-map.ts';

export interface WorldPress {
  readonly pointerId: number;
  update(x: number, y: number, now: number): void;
  finish(x: number, y: number, now: number): void;
  cancel(): void;
}

export function beginWorldPress(input: Input, world: World, pointerId: number, ox: number, oy: number, at: number): WorldPress {
  const dialogue = world.dialogue;
  const line = dialogue?.index;
  let held: boolean = false;
  let done: boolean = false;
  const cancel = (): void => {
    if (held) input.releaseHold();
    held = false;
    done = true;
  };
  return {
    pointerId,
    update(x: number, y: number, now: number): void {
      if (done || dialogue !== null) return;
      if (world.dialogue !== null) {
        cancel();
        return;
      }
      if (held) input.moveHold(x, y);
      else if (now - at >= TOUCH.pinchJoinMs) {
        input.holdAt(x, y);
        held = true;
      }
    },
    finish(x: number, y: number, now: number): void {
      if (!done && world.dialogue === dialogue && dialogue?.index === line) {
        if (held) input.moveHold(x, y);
        else if (isTap(x - ox, y - oy, now - at)) input.tap(ox, oy);
      }
      cancel();
    },
    cancel,
  };
}
