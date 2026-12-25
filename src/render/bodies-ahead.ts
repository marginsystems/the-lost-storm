import type { Object3D } from 'three';
import type { NpcDef, ZoneDef } from '../../sim/content/types.ts';
import { awaitedPeople } from '../../sim/world/awaited.ts';
import type { World } from '../../sim/world/types.ts';
import type { MonsterRoster } from './monster-roster.ts';
import type { NpcBodies } from './npc-bodies.ts';
import type { FramePacer } from './paced-work.ts';
import { workPaced } from './paced-work.ts';
import { zoneBodies, type ZoneBody } from './zone-bodies.ts';

export interface AheadBodies {
  readonly npcs: Pick<NpcBodies, 'expectOne'>;
  readonly roster: Pick<MonsterRoster, 'echoesAhead' | 'stock'>;
}

type BodyMaker = () => Object3D | null;

export async function raiseBodiesAhead(world: World, zone: ZoneDef, { npcs, roster }: AheadBodies, pacer: FramePacer): Promise<readonly Object3D[]> {
  const from: ZoneDef = world.zone;
  const raised: Object3D[] = [];
  const enemies: BodyMaker[] = [...zoneBodies(world.content, zone).values()].map(({ def }: ZoneBody): BodyMaker => (): Object3D | null => roster.stock(def));
  const people: BodyMaker[] = awaitedPeople(world, zone).map((def: NpcDef): BodyMaker => (): Object3D | null => npcs.expectOne(def));
  const make = (maker: BodyMaker): void => {
    const body: Object3D | null = maker();
    if (body !== null) raised.push(body);
  };
  await workPaced([...enemies, ...people], make, pacer, 0, null, (): boolean => world.zone === from);
  return world.zone === from ? [...raised, ...(await roster.echoesAhead(world, zone, pacer))] : raised;
}
