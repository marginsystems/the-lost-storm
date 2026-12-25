import type { Object3D } from 'three';
import type { World, WorldEvent } from '../../sim/world/types.ts';
import type { BodyFlames } from './body-flames.ts';
import { createBodyFlames } from './body-flames.ts';
import type { FireBursts, FireKit } from './fire-burst.ts';
import { createFireBursts } from './fire-burst.ts';
import type { FireCurtains } from './fire-curtain.ts';
import { createFireCurtains } from './fire-curtain.ts';
import type { FireEmbers } from './fire-embers.ts';
import { createFireEmbers } from './fire-embers.ts';
import type { FlameTongues } from './flame-tongues.ts';
import { createFlameTongues } from './flame-tongues.ts';
import type { Spray } from './spark-spray.ts';

export interface FireSetKit extends Omit<FireKit, 'flame' | 'embers'> {
  readonly parent: Object3D;
  readonly density: () => number;
}

export interface FireSet {
  readonly flame: Spray;
  readonly embers: Spray;
  take(event: WorldEvent): void;
  update(dt: number, world: World): void;
  clear(): void;
}

export function createFireSet(kit: FireSetKit): FireSet {
  const tongues: FlameTongues = createFlameTongues(kit.parent, kit.density);
  const embers: FireEmbers = createFireEmbers(kit.parent, kit.density);
  const bodies: BodyFlames = createBodyFlames(tongues, embers.spray);
  const bursts: FireBursts = createFireBursts({ ...kit, flame: tongues.spray, embers: embers.spray });
  const curtains: FireCurtains = createFireCurtains(kit.parent);
  return {
    flame: tongues.spray,
    embers: embers.spray,
    take: (event: WorldEvent): void => bursts.take(event),
    update(dt: number, world: World): void {
      bursts.update(dt, world);
      curtains.update(dt, world);
      bodies.update(dt, world);
      tongues.update(dt, world.time);
      embers.update(dt, world.player.pos);
    },
    clear(): void {
      bursts.clear();
      curtains.clear();
      bodies.clear();
      tongues.clear();
      embers.clear();
    },
  };
}
