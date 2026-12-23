import type { Color, Object3D } from 'three';
import { MathUtils } from 'three';
import type { World } from '../../sim/world/types.ts';
import { GROUND_LIGHT, spread } from './ground-light.ts';
import type { LightArms } from './light-arms.ts';
import { createLightArms } from './light-arms.ts';
import { floorUp } from './terrain-lift.ts';

export const ROOT_HOLD = {
  radius: 1.35,
  grip: 0.48,
  close: 0.16,
  open: 0.24,
  rise: 0.06,
  turn: 0.9,
  unwind: 0.5,
  strain: 0.06,
  strainRate: 19,
  height: GROUND_LIGHT.height + 0.06,
  shape: { arms: 3, arc: 1.75, pitch: 0.34, taper: 0.8, wobble: 0.05, halo: { width: 0.17, strength: 0.8 }, core: { width: 0.054, strength: 1.9, grain: 0.2 } },
} as const;

export interface HoldPose {
  readonly reach: number;
  readonly turn: number;
  readonly strength: number;
}

export interface RootHolds {
  catch(actorId: number, color: Color): void;
  update(dt: number, world: World): void;
  clear(): void;
}

interface Hold {
  readonly arms: LightArms;
  held: number;
  freed: number;
}

export function holdPose(held: number, freed: number): HoldPose {
  const shut: number = spread(Math.min(1, held / ROOT_HOLD.close));
  const away: number = Math.min(1, freed / ROOT_HOLD.open);
  const sprung: number = spread(away);
  return {
    reach: 1 - (1 - ROOT_HOLD.grip) * shut * (1 - sprung),
    turn: ROOT_HOLD.turn * shut - ROOT_HOLD.unwind * sprung + Math.sin(held * ROOT_HOLD.strainRate) * ROOT_HOLD.strain * shut,
    strength: Math.min(1, held / ROOT_HOLD.rise) * (1 - MathUtils.smoothstep(away, 0, 1)),
  };
}

export function createRootHolds(parent: Object3D): RootHolds {
  const colors: Map<number, Color> = new Map<number, Color>();
  const holds: Map<number, Hold> = new Map<number, Hold>();

  const drop = (id: number, hold: Hold): void => {
    hold.arms.dispose();
    holds.delete(id);
  };

  const grab = (id: number, color: Color): Hold => {
    const old: Hold | undefined = holds.get(id);
    if (old !== undefined) drop(id, old);
    const arms: LightArms = createLightArms(color, ROOT_HOLD.radius, Math.random() * Math.PI * 2, ROOT_HOLD.shape);
    for (const mesh of arms.meshes) parent.add(mesh);
    const hold: Hold = { arms, held: 0, freed: 0 };
    holds.set(id, hold);
    return hold;
  };

  return {
    catch(actorId: number, color: Color): void {
      colors.set(actorId, color);
    },
    update(dt: number, world: World): void {
      for (const hero of world.heroes) {
        const held: boolean = hero.alive && hero.root > 0;
        const color: Color | undefined = colors.get(hero.id);
        let hold: Hold | undefined = holds.get(hero.id);
        if (held && color !== undefined && (hold === undefined || hold.freed > 0)) hold = grab(hero.id, color);
        if (hold === undefined) continue;
        if (held) hold.held += dt;
        else hold.freed += dt;
        if (hold.freed >= ROOT_HOLD.open) {
          drop(hero.id, hold);
          continue;
        }
        const { reach, turn, strength }: HoldPose = holdPose(hold.held, hold.freed);
        hold.arms.place(hero.pos.x, floorUp(hero.pos.x, ROOT_HOLD.height, hero.pos.z), hero.pos.z);
        hold.arms.pose({ front: reach, turn, strength, time: hold.held + hold.freed });
      }
    },
    clear(): void {
      for (const [id, hold] of holds) drop(id, hold);
      colors.clear();
    },
  };
}
