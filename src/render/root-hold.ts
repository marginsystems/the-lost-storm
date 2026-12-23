import type { BufferGeometry, Color, Mesh, Object3D, ShaderMaterial } from 'three';
import { MathUtils } from 'three';
import type { World } from '../../sim/world/types.ts';
import { spread } from './ground-light.ts';
import type { Mote } from './hit-matter.ts';
import { createRootClaws } from './root-claws.ts';
import { landingMotes } from './shot-dust.ts';
import type { Scatter } from './spark-spray.ts';
import { floorUp } from './terrain-lift.ts';

export const ROOT_HOLD = {
  close: 0.17,
  open: 0.26,
  under: 0.78,
  wide: 1.45,
  kick: 1.5,
  turn: 0.8,
  unwind: 0.45,
  strain: 0.045,
  strainRate: 23,
  heave: 0.035,
  heaveRate: 9,
  chipSides: 3,
  chipReach: 0.5,
  chipShare: 0.55,
} as const;

export interface HoldPose {
  readonly rise: number;
  readonly width: number;
  readonly turn: number;
}

export interface RootHolds {
  seize(actorId: number, color: Color): void;
  update(dt: number, world: World): void;
  clear(): void;
}

interface Hold {
  readonly claws: Mesh<BufferGeometry, ShaderMaterial>;
  readonly facing: number;
  held: number;
  freed: number;
}

export function kicked(share: number): number {
  const left: number = Math.min(1, Math.max(0, share)) - 1;
  return 1 + (ROOT_HOLD.kick + 1) * left * left * left + ROOT_HOLD.kick * left * left;
}

export function holdPose(held: number, freed: number): HoldPose {
  const shut: number = spread(Math.min(1, held / ROOT_HOLD.close));
  const away: number = Math.min(1, freed / ROOT_HOLD.open);
  const sprung: number = spread(away);
  const straining: number = shut * (1 - away);
  return {
    rise: kicked(held / ROOT_HOLD.close) * (1 - MathUtils.smoothstep(away, 0, 1)),
    width: 1 + (ROOT_HOLD.wide - 1) * (1 - shut * (1 - sprung)) + Math.sin(held * ROOT_HOLD.heaveRate) * ROOT_HOLD.heave * straining,
    turn: ROOT_HOLD.turn * shut - ROOT_HOLD.unwind * sprung + Math.sin(held * ROOT_HOLD.strainRate) * ROOT_HOLD.strain * straining,
  };
}

export function createRootHolds(parent: Object3D, scatter: Scatter, density: () => number): RootHolds {
  const colors: Map<number, Color> = new Map<number, Color>();
  const holds: Map<number, Hold> = new Map<number, Hold>();

  const drop = (id: number, hold: Hold): void => {
    hold.claws.removeFromParent();
    hold.claws.material.dispose();
    holds.delete(id);
  };

  const breakFloor = (x: number, z: number, facing: number): void => {
    const motes: Mote[] = [];
    for (let side: number = 0; side < ROOT_HOLD.chipSides; side += 1) {
      const angle: number = facing + (side / ROOT_HOLD.chipSides) * Math.PI * 2;
      const direction = { x: Math.cos(angle), z: Math.sin(angle) };
      motes.push(...landingMotes({ body: 'thorn', landing: 'floor', x: x + direction.x * ROOT_HOLD.chipReach, up: 0, z: z + direction.z * ROOT_HOLD.chipReach, direction }, density() * ROOT_HOLD.chipShare, Math.random));
    }
    scatter(x, z, motes);
  };

  const grab = (id: number, color: Color, x: number, z: number): Hold => {
    const old: Hold | undefined = holds.get(id);
    if (old !== undefined) drop(id, old);
    const facing: number = Math.random() * Math.PI * 2;
    const hold: Hold = { claws: createRootClaws(color), facing, held: 0, freed: 0 };
    parent.add(hold.claws);
    holds.set(id, hold);
    breakFloor(x, z, facing);
    return hold;
  };

  return {
    seize(actorId: number, color: Color): void {
      colors.set(actorId, color);
    },
    update(dt: number, world: World): void {
      for (const hero of world.heroes) {
        const held: boolean = hero.alive && hero.root > 0;
        const color: Color | undefined = colors.get(hero.id);
        let hold: Hold | undefined = holds.get(hero.id);
        if (held && color !== undefined && (hold === undefined || hold.freed > 0)) hold = grab(hero.id, color, hero.pos.x, hero.pos.z);
        if (hold === undefined) continue;
        if (held) hold.held += dt;
        else hold.freed += dt;
        if (hold.freed >= ROOT_HOLD.open) {
          drop(hero.id, hold);
          continue;
        }
        const { rise, width, turn }: HoldPose = holdPose(hold.held, hold.freed);
        hold.claws.position.set(hero.pos.x, floorUp(hero.pos.x, (rise - 1) * ROOT_HOLD.under, hero.pos.z), hero.pos.z);
        hold.claws.rotation.y = hold.facing + turn;
        hold.claws.scale.set(width, 1, width);
      }
    },
    clear(): void {
      for (const [id, hold] of holds) drop(id, hold);
      colors.clear();
    },
  };
}
