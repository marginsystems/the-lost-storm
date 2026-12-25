import type { Content, MonsterDef, ZoneDef, ZonePack } from '../content/types.ts';
import type { CompanionKind, RunCompanions } from '../content/run-table-types.ts';
import { FORK_POWERS } from '../content/run-table-types.ts';
import type { ZoneProp } from '../content/zone-types.ts';
import { composeFloor } from './descent-compose.ts';
import { mixPacks } from './descent-pack.ts';
import { createRng } from '../rng.ts';
import { t } from '../text/translate.ts';
import { PLAYER_SIDE } from '../content/combat-types.ts';
import { regardOf } from './factions.ts';
import { levelMonsters } from './run-picks.ts';
import { stairAt } from './stair-exit.ts';
import type { RunSetup } from './run-types.ts';

export const PATH = {
  seedMax: 2147483647, forks: 2, extraAt: 6, cell: 2, centre: 22, width: 45, crown: 10,
  legMin: 21, legMax: 26, laneMin: 7, laneMax: 11, gate: 5, clearShare: 0.32, gold: 0.5,
  powers: FORK_POWERS,
} as const;

export interface Fork {
  readonly cut: number;
  readonly split?: number;
  readonly redLeft: boolean;
  readonly power: string;
  readonly left: number;
  readonly right: number;
}

export interface Floor {
  readonly boundary: string;
  readonly forks: readonly Fork[];
  readonly arena: number;
  readonly middle: number;
  readonly fog: WeakMap<object, Uint8Array>;
}

const descent = Symbol('descent');
type Ground = ZoneDef & { readonly [descent]?: Floor };

export function floorOf(zone: Ground): Floor | undefined {
  return zone[descent];
}

export function forkCount(depth: number): number {
  return PATH.forks + Number(depth >= PATH.extraAt);
}

export function powerName(id: string): string {
  if (id === 'smouldering') return t('fire trail');
  if (id === 'swift') return t('faster movement');
  if (id === 'brutal') return t('harder hits');
  return t('stagger resistance');
}

export function pathPowers(zone: ZoneDef, setup: RunSetup): string[] {
  const choices = setup.route?.choices;
  return floorOf(zone)?.forks.flatMap((fork, index): string[] => choices?.[index] === true ? [fork.power] : []) ?? [];
}

function position(index: number): number {
  return (index + 0.5) * PATH.cell;
}

export interface Crowd {
  readonly monsters: readonly MonsterDef[];
  readonly companions: readonly CompanionKind[];
}

export function descentCrowd(content: Content, host: ZoneDef, enemies: readonly MonsterDef[]): Crowd {
  const companions: readonly CompanionKind[] = content.runTable.companions?.find((entry: RunCompanions): boolean => entry.ground === host.id)?.monsters ?? [];
  const joining: MonsterDef[] = companions.flatMap((kind: CompanionKind): MonsterDef[] => {
    const monster: MonsterDef | undefined = enemies.some((enemy: MonsterDef): boolean => enemy.id === kind.monster) ? undefined : content.monsters.get(kind.monster);
    return monster === undefined ? [] : [monster];
  });
  return { monsters: [...enemies, ...joining], companions };
}

export function buildDescent(content: Content, host: ZoneDef, setup: RunSetup | null): ZoneDef {
  if (setup?.route === undefined || setup.zone !== host.id || setup.pins.length > 0) return host;
  const enemies: MonsterDef[] = levelMonsters(content, host).filter((monster): boolean => monster.behaviour.type !== 'fixed' && regardOf(content, PLAYER_SIDE, monster.faction) === 'hostile');
  if (enemies.length === 0) return host;
  const rng = createRng(setup.route.seed);
  const ambience = { ...host.ambience, background: host.ambience.abyss, haze: { ...host.ambience.haze, color: host.ambience.background } };
  if (setup.route.layout === 2) {
    const { monsters, companions } = descentCrowd(content, host, enemies);
    const { floor, tiles, floors, outside, props, playerStart, stair, packs } = composeFloor(host.id, monsters, rng, forkCount(setup.depth), PATH);
    const composed: Ground = {
      ...host, ambience, [descent]: floor, name: t('The Descent · {ground}', { ground: host.name }), terrain: null, cellSize: PATH.cell, floorHeight: 0,
      tiles, grewFrom: null, floors, outside, walls: null, props, scatter: [], playerStart, packs: mixPacks(host, monsters, packs, content.skills, setup.route.seed, companions), packReturn: null, surge: null,
      exits: content.runTable.stair === undefined ? [] : [stairAt(stair)], checkpoints: [], waypoint: { ...playerStart, marker: null, radius: 2 }, portalSpot: null, deathReturn: null,
      npcs: [], voices: [], scenes: [], flash: null, drifts: [], triggers: [], moments: null, tunnels: [], falls: [],
    };
    return composed;
  }
  const lengths = Array.from({ length: forkCount(setup.depth) }, (): number => rng.int(PATH.legMin, PATH.legMax));
  const middle = PATH.centre;
  const start: number = PATH.crown + lengths.reduce((a, b): number => a + b, 0);
  const tiles: string[][] = Array.from({ length: start + 9 }, (): string[] => Array.from({ length: PATH.width }, (): string => ' '));
  const packs: ZonePack[] = [];
  const props: ZoneProp[] = [];
  const forks: Fork[] = [];
  const powers: string[] = [...PATH.powers];
  const ground = rng.chance(0.5) ? 'hall_stone' : 'cracked_basalt';
  const paint = (x: number, z: number, width: number, height: number, tile: string): void => {
    for (let row = z - height; row <= z + height; row += 1) {
      const line = tiles[row];
      if (line === undefined) continue;
      for (let col = x - width; col <= x + width; col += 1) line[col] = tile;
    }
  };
  const prop = (id: string, x: number, z: number): void => {
    props.push({ prop: id, x: position(x), z: position(z), y: 0, rotationDegrees: 0, when: [] });
  };
  const pack = (x: number, z: number): void => {
    const enemy = enemies[rng.int(0, enemies.length - 1)];
    if (enemy === undefined) return;
    packs.push({ x: position(x), z: position(z), members: [{ monster: enemy.id, count: rng.int(3, 5), mods: [] }], when: [] });
  };
  let from: number = start;
  for (const length of lengths) {
    const to = from - length;
    const redLeft = rng.chance(0.5);
    const power = powers.splice(rng.int(0, powers.length - 1), 1)[0] ?? PATH.powers[0];
    const left: number = middle - rng.int(PATH.laneMin, PATH.laneMax);
    const right: number = middle + rng.int(PATH.laneMin, PATH.laneMax);
    forks.push({ cut: position(from - PATH.gate), left: position(left), right: position(right), redLeft, power });
    paint(middle, from, 5, 4, 'h');
    for (const x of [left, right]) {
      const risk = (x < middle) === redLeft;
      const away: number = x < middle ? -1 : 1;
      const centre = from - Math.floor(length / 2);
      const bend = rng.int(-1, 3) * away;
      const lane = risk ? 'r' : 'b';
      const span: number = Math.abs(x - middle);
      for (const end of [from, to]) {
        paint(middle + away * Math.floor(span / 2), end, Math.ceil(span / 2) + 2, 2, 'h');
        paint(middle + away * Math.ceil(span / 2), end, Math.floor((span - 1) / 2), 0, lane);
      }
      paint(x, centre, 2, Math.ceil(length / 2), 'h');
      paint(x, centre, 0, Math.floor(length / 2), lane);
      paint(x + bend, centre, rng.int(4, 6), rng.int(4, 5), 'h');
      paint(x + bend, centre, 2, 2, lane);
      for (const side of [-1, 1]) {
        prop(risk ? 'banner_red' : 'banner_blue', x + side * 2, from - 3);
        prop(risk ? 'torch' : 'cave_crystal', x + side * 2, from - 4);
        prop('hall_pier', x + bend + side * 4, centre);
      }
      pack(x + bend, centre + 2);
      pack(x + bend, centre - 2);
    }
    if (to !== PATH.crown) pack(middle, to);
    from = to;
  }
  paint(middle, PATH.crown, 8, 7, 'h');
  paint(middle, PATH.crown, 5, 5, 'b');
  paint(middle, PATH.crown, 4, 4, 'h');
  for (const side of [-1, 1]) {
    prop('great_lamp_lit', middle + side * 5, PATH.crown - 5);
    prop('great_lamp_lit', middle + side * 5, PATH.crown + 5);
  }
  const playerStart = { x: position(middle), z: position(start) };
  const zone: Ground = {
    [descent]: { boundary: 'first_margin', forks, arena: position(PATH.crown + 4), middle: position(middle), fog: new WeakMap() },
    ...host, ambience, name: t('The Descent · {ground}', { ground: host.name }), terrain: null, cellSize: PATH.cell, floorHeight: 0,
    tiles: tiles.map((row): string => row.join('')), grewFrom: null, floors: { h: ground, r: 'scorched_stone', b: 'hall_inlay' },
    outside: { surface: 'basalt', reach: 3, edge: null, barrier: null }, walls: null, props, scatter: [], playerStart, packs, packReturn: null, surge: null,
    exits: [], checkpoints: [], waypoint: { ...playerStart, marker: null, radius: 2 }, portalSpot: null, deathReturn: null,
    npcs: [], voices: [], scenes: [], flash: null, drifts: [], triggers: [], moments: null, tunnels: [], falls: [],
  };
  return zone;
}
