import type { World } from '../../sim/world/types.ts';
import { stairName } from '../hud/descent-hoard.ts';

export interface StairLabel {
  show(world: Pick<World, 'run' | 'content'>): void;
}

export function createStairLabel(parent: HTMLElement): StairLabel {
  const name: HTMLElement = document.createElement('b');
  name.className = 'stair-name';
  parent.append(name);
  let shown: string = '';
  return {
    show(world: Pick<World, 'run' | 'content'>): void {
      const text: string = stairName(world);
      if (text === shown) return;
      shown = text;
      name.textContent = text;
    },
  };
}
