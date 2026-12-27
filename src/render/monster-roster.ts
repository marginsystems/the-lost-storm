import { Color, type Object3D, type Scene } from 'three';
import type { Content, MonsterDef, ZoneDef } from '../../sim/content/types.ts';
import type { MonsterState, World } from '../../sim/world/types.ts';
import { warnInConsole } from '../backend/console-log.ts';
import type { ActorView } from './actor-view.ts';
import { bodyArrived, chooseBody, type BodyChoice } from './body-choice.ts';
import { startSwap, type BodySwap } from './body-swap.ts';
import type { CharacterLibrary, LoadedRig } from './character-loader.ts';
import type { ContactShadowPool } from './contact-shadow.ts';
import { createEchoBodies, type EchoBodies } from './echo-bodies.ts';
import { restAccent } from './monster-accent.ts';
import { INNER_LIGHT } from './inner-light.ts';
import { createMonsterBodyMaker, echoLook, showBody, type EchoLook, type MonsterBodyMaker } from './monster-body.ts';
import { createMonsterPool, type MonsterPool } from './monster-pool.ts';
import type { FramePacer } from './paced-work.ts';
import { zoneBodies } from './zone-bodies.ts';

export const MONSTER_ROSTER = {
  warnWearAfter: 4,
  firstSpawnTime: 1e-3,
} as const;

const REST_SHADE: Color = new Color(0xffffff);

export interface MonsterEntry {
  readonly def: MonsterDef;
  readonly view: ActorView;
  readonly spawnTime: number;
  readonly echo: EchoLook | null;
  readonly partial: boolean;
  readonly standIn: boolean;
  readonly placed: boolean;
  checked: boolean;
  warnWearAt: number | null;
  swap: BodySwap<ActorView> | null;
}

export interface MonsterRosterHooks {
  heroRigId(): string;
  unloaded(def: MonsterDef, rig: LoadedRig): string[];
  stillMissing(monsterId: number, defId: string, pieces: string): void;
}

export interface MonsterRoster {
  get(monsterId: number): MonsterEntry | undefined;
  entryFor(world: World, monster: MonsterState, placed: boolean): MonsterEntry | null;
  rebuilt(monster: MonsterState, entry: MonsterEntry, time: number): MonsterEntry;
  retire(this: void, entry: MonsterEntry): void;
  release(monsterId: number): void;
  retireAll(): void;
  standIns(zone: ZoneDef): Object3D[];
  prepareEchoes(world: World): Promise<Object3D[]>;
  echoesAhead(world: World, zone: ZoneDef, pacer: FramePacer): Promise<Object3D[]>;
  stock(def: MonsterDef): Object3D | null;
  buildSpares(): void;
  forgetSpares(): void;
}

export function standDown(view: ActorView): void {
  view.rig.setGear([]);
  view.standDown();
}

export function createMonsterRoster(scene: Scene, library: CharacterLibrary, content: Content, feather: boolean, pacer: FramePacer, hooks: MonsterRosterHooks, shadows?: ContactShadowPool): MonsterRoster {
  const monsters: Map<number, MonsterEntry> = new Map<number, MonsterEntry>();
  const makeBody: MonsterBodyMaker = createMonsterBodyMaker(library, content, feather, shadows);
  const echoes: EchoBodies = createEchoBodies(makeBody);
  const echoesNext: EchoBodies = createEchoBodies(makeBody);
  const pool: MonsterPool<ActorView> = createMonsterPool<ActorView>({
    make: (def: MonsterDef): ActorView | null => makeBody({ def, facing: 0 }),
    rest(view: ActorView): void {
      view.detach();
      restAccent(view.rig, REST_SHADE);
      view.rig.setInnerLight(INNER_LIGHT.steady);
      view.rig.setShade(REST_SHADE, 0, false, 0);
    },
    pacer,
    warn: warnInConsole,
  });
  const lateRigs: Set<string> = new Set<string>();
  const warnLate = (rig: string, label: string): void => {
    if (lateRigs.has(rig)) return;
    lateRigs.add(rig);
    warnInConsole(`Rig ${rig} has not loaded; ${label} and every other monster on it are drawn with a stand-in body until it does`);
  };
  const retire = (entry: MonsterEntry): void => {
    if (entry.swap !== null) {
      entry.swap.old.dispose();
      entry.swap = null;
      showBody(entry.view, entry.echo, 1);
    }
    if (entry.echo === null && !entry.partial && !entry.standIn) pool.keep(entry.def, entry.view);
    else entry.view.dispose();
  };
  const bodyFor = (monster: MonsterState, echo: EchoLook | null, partial: boolean, rig: LoadedRig | undefined): ActorView | null => {
    const pooled: ActorView | null = partial || echo !== null ? null : pool.take(monster.def);
    if (pooled === null) return makeBody({ def: monster.def, facing: monster.facing, echo, partial, rig });
    pooled.face(monster.facing);
    pooled.revive();
    return pooled;
  };
  return {
    get: (monsterId: number): MonsterEntry | undefined => monsters.get(monsterId),
    entryFor(world: World, monster: MonsterState, placed: boolean): MonsterEntry | null {
      const existing: MonsterEntry | undefined = monsters.get(monster.id);
      if (existing !== undefined) return existing;
      const choice: BodyChoice<LoadedRig> = chooseBody(library.rigs, monster.def.rig, content.rigs.get(monster.def.rig)?.frame ?? null, hooks.heroRigId());
      if (choice.kind === 'none') return null;
      const standIn: boolean = choice.kind === 'stand_in';
      const missing: string[] = hooks.unloaded(monster.def, choice.rig);
      const partial: boolean = standIn || missing.length > 0;
      if (standIn) warnLate(monster.def.rig, `${monster.def.id} (#${monster.id})`);
      const prepared = partial || standIn ? null : echoes.take(world, monster);
      const echo: EchoLook | null = prepared?.echo ?? echoLook(world, monster);
      const view: ActorView | null = prepared?.view ?? bodyFor(monster, echo, partial, standIn ? choice.rig : undefined);
      if (view === null) return null;
      scene.add(view.rig.root);
      const entry: MonsterEntry = { def: monster.def, view, spawnTime: Math.max(monster.spawnTime, MONSTER_ROSTER.firstSpawnTime), echo, partial, standIn, placed, checked: false, warnWearAt: partial ? world.time + MONSTER_ROSTER.warnWearAfter : null, swap: null };
      monsters.set(monster.id, entry);
      if (monster.yielded) standDown(view);
      else if (!monster.alive) view.die();
      return entry;
    },
    rebuilt(monster: MonsterState, entry: MonsterEntry, time: number): MonsterEntry {
      if ((!entry.standIn && !entry.partial) || entry.swap !== null) return entry;
      const own: LoadedRig | undefined = library.rigs.get(monster.def.rig);
      if (own === undefined || !monster.alive) return entry;
      const missing: string[] = hooks.unloaded(monster.def, own);
      if (!bodyArrived(entry, true, missing)) {
        if (entry.warnWearAt !== null && time >= entry.warnWearAt) {
          hooks.stillMissing(monster.id, monster.def.id, missing.join(', '));
          entry.warnWearAt = null;
        }
        return entry;
      }
      const view: ActorView | null = makeBody({ def: monster.def, facing: monster.facing, echo: entry.echo, partial: missing.length > 0, rig: own });
      if (view === null) return entry;
      showBody(view, entry.echo, 0);
      scene.add(view.rig.root);
      const next: MonsterEntry = { ...entry, view, partial: missing.length > 0, standIn: false, checked: false, warnWearAt: missing.length > 0 ? time + MONSTER_ROSTER.warnWearAfter : null, swap: startSwap(entry.view) };
      monsters.set(monster.id, next);
      return next;
    },
    retire,
    release(monsterId: number): void {
      monsters.delete(monsterId);
    },
    retireAll(): void {
      for (const entry of monsters.values()) retire(entry);
      monsters.clear();
    },
    standIns(zone: ZoneDef): Object3D[] {
      return pool.prepare(zoneBodies(content, zone)).map((view: ActorView): Object3D => view.rig.root);
    },
    prepareEchoes: (world: World): Promise<Object3D[]> => echoes.prepare(world, pacer),
    echoesAhead: (world: World, zone: ZoneDef, ahead: FramePacer): Promise<Object3D[]> => echoesNext.prepare(world, ahead, zone),
    stock: (def: MonsterDef): Object3D | null => pool.stock(def)?.rig.root ?? null,
    buildSpares(): void {
      pool.buildSpares();
    },
    forgetSpares(): void {
      echoes.clear();
      echoesNext.clear();
      pool.forgetSpares();
    },
  };
}
