import type { SkillDef } from '../content/types.ts';
import { isFields } from '../content/read.ts';
import type { Vec2 } from '../math.ts';
import { freshPlayer } from '../world/create.ts';
import type { NpcState } from '../world/npc-types.ts';
import type { HazardState, ProjectileState } from '../world/delivery-types.ts';
import type { AreaState, GroundItem, MomentState, MonsterState, PlayerState, World } from '../world/types.ts';
import type { WardState } from '../world/wards.ts';
import type { MinionState } from '../world/minion-types.ts';

export const OTHER_HERO_FIELDS: readonly string[] = [
  'id',
  'kind',
  'hero',
  'party',
  'pos',
  'facing',
  'knock',
  'radius',
  'life',
  'maxLife',
  'action',
  'pivot',
  'root',
  'tempo',
  'tempoTime',
  'brand',
  'burn',
  'alive',
  'deadTime',
  'moving',
  'motion',
  'gait',
  'wielding',
  'level',
  'equipped',
  'held',
  'invulnerable',
  'walked',
  'powers',
  'momentum',
  'stats',
  'skills',
  'tailwind',
];

export interface ListSpec<T extends { readonly id: number }> {
  readonly name: string;
  readonly fields: readonly string[] | null;
  readonly always: boolean;
  project?(entity: T): Readonly<Record<string, unknown>>;
  of(world: World): readonly T[];
  set(world: World, list: T[]): void;
  is(value: unknown): value is T;
  at(entity: T): Vec2;
  make(world: World): T | null;
}

function numbered(value: unknown): value is Readonly<Record<string, unknown>> & { readonly id: number } {
  return isFields(value) && typeof value.id === 'number';
}

function placed(value: unknown): boolean {
  return numbered(value) && isFields(value.pos) && typeof value.pos.x === 'number' && typeof value.pos.z === 'number';
}

export const MONSTERS: ListSpec<MonsterState> = {
  name: 'monsters',
  fields: null,
  always: false,
  of: (world: World): readonly MonsterState[] => world.monsters,
  set: (world: World, list: MonsterState[]): void => {
    world.monsters = list;
  },
  is: (value: unknown): value is MonsterState => placed(value) && isFields(value) && value.kind === 'monster' && isFields(value.def),
  at: (entity: MonsterState): Vec2 => entity.pos,
  make: (): null => null,
};

export const NPCS: ListSpec<NpcState> = {
  name: 'npcs',
  fields: null,
  always: false,
  of: (world: World): readonly NpcState[] => world.npcs,
  set: (world: World, list: NpcState[]): void => {
    world.npcs = list;
  },
  is: (value: unknown): value is NpcState => placed(value) && isFields(value) && isFields(value.def),
  at: (entity: NpcState): Vec2 => entity.pos,
  make: (): null => null,
};

export const PROJECTILES: ListSpec<ProjectileState> = {
  name: 'projectiles',
  fields: null,
  always: false,
  of: (world: World): readonly ProjectileState[] => world.projectiles,
  set: (world: World, list: ProjectileState[]): void => {
    world.projectiles = list;
  },
  is: (value: unknown): value is ProjectileState => placed(value) && isFields(value) && isFields(value.skill),
  at: (entity: ProjectileState): Vec2 => entity.pos,
  make: (): null => null,
};

export const MINIONS: ListSpec<MinionState> = {
  name: 'minions',
  fields: null,
  always: false,
  of: (world: World): readonly MinionState[] => world.minions,
  set: (world: World, list: MinionState[]): void => {
    world.minions = list;
  },
  is: (value: unknown): value is MinionState => placed(value) && isFields(value) && isFields(value.def) && isFields(value.attack),
  at: (entity: MinionState): Vec2 => entity.pos,
  make: (): null => null,
};

export const HAZARDS: ListSpec<HazardState> = {
  name: 'hazards',
  fields: null,
  always: false,
  of: (world: World): readonly HazardState[] => world.hazards,
  set: (world: World, list: HazardState[]): void => {
    world.hazards = list;
  },
  is: (value: unknown): value is HazardState => placed(value) && isFields(value) && isFields(value.skill),
  at: (entity: HazardState): Vec2 => entity.pos,
  make: (): null => null,
};

export const AREAS: ListSpec<AreaState> = {
  name: 'areas',
  fields: null,
  always: false,
  of: (world: World): readonly AreaState[] => world.areas,
  set: (world: World, list: AreaState[]): void => {
    world.areas = list;
  },
  is: (value: unknown): value is AreaState => placed(value) && isFields(value) && isFields(value.skill),
  at: (entity: AreaState): Vec2 => entity.pos,
  make: (): null => null,
};

export const WARDS: ListSpec<WardState> = {
  name: 'wards',
  fields: null,
  always: false,
  of: (world: World): readonly WardState[] => world.wards,
  set: (world: World, list: WardState[]): void => {
    world.wards = list;
  },
  is: (value: unknown): value is WardState => placed(value) && isFields(value) && isFields(value.def),
  at: (entity: WardState): Vec2 => entity.pos,
  make: (): null => null,
};

export const MOMENTS: ListSpec<MomentState> = {
  name: 'moments',
  fields: null,
  always: false,
  of: (world: World): readonly MomentState[] => world.moments,
  set: (world: World, list: MomentState[]): void => {
    world.moments = list;
  },
  is: (value: unknown): value is MomentState => placed(value) && isFields(value) && isFields(value.def),
  at: (entity: MomentState): Vec2 => entity.pos,
  make: (): null => null,
};

export const GROUND: ListSpec<GroundItem> = {
  name: 'ground',
  fields: null,
  always: false,
  of: (world: World): readonly GroundItem[] => world.ground,
  set: (world: World, list: GroundItem[]): void => {
    world.ground = list;
  },
  is: (value: unknown): value is GroundItem => placed(value) && isFields(value) && isFields(value.content),
  at: (entity: GroundItem): Vec2 => entity.pos,
  make: (): null => null,
};

export const OTHER_HEROES: ListSpec<PlayerState> = {
  name: 'heroes',
  fields: OTHER_HERO_FIELDS,
  project: (hero: PlayerState): Readonly<Record<string, unknown>> => ({
    ...hero,
    stats: { attackSpeed: hero.stats.attackSpeed },
    skills: hero.skills.map((skill: SkillDef | null): SkillDef | null => skill !== null && skill.id === hero.momentum.skill ? skill : null),
  }),
  always: true,
  of: (world: World): readonly PlayerState[] => world.heroes,
  set: (world: World, list: PlayerState[]): void => {
    world.heroes.splice(0, world.heroes.length, ...list);
  },
  is: (value: unknown): value is PlayerState => placed(value) && isFields(value) && value.kind === 'player',
  at: (entity: PlayerState): Vec2 => entity.pos,
  make: (world: World): PlayerState => freshPlayer(world.content, null, null),
};
