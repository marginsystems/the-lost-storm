import { PLAYER_SIDE } from '../content/combat-types.ts';
import type { Content, MonsterDef, SkillDef, StatBlock, ZoneDef } from '../content/types.ts';
import { facingOf, type ReadonlyVec2, type Vec2 } from '../math.ts';
import { stepPowerState } from '../powers.ts';
import { stepStances } from '../stances.ts';
import { effectiveAttackSpeed } from '../stats.ts';
import { stepAreas, timeScaleOf } from './areas.ts';
import { stepBurns } from './burn.ts';
import { endChannels, stepChannelTrails } from './channels.ts';
import { refreshPlayer } from './character.ts';
import { createWorld } from './create.ts';
import { regardOf } from './factions.ts';
import { stepHazards } from './hazards.ts';
import { stepHeat } from './heat.ts';
import { stepMinions } from './minions.ts';
import { aimGlide, MOMENTUM } from './momentum.ts';
import { separateActors, settleGaits, stepKnock, stepTimers, strideOf } from './movement.ts';
import { stepPlayer } from './player.ts';
import { stepRecovery } from './poise.ts';
import { endTravel, startSkill, steerAction, stepEchoes, stepProjectiles, strikeFrom } from './skills.ts';
import { spawnMonster } from './spawn.ts';
import type { ActorState, MonsterState, PlayerState, World } from './types.ts';
import { startZone } from './zones.ts';
import { REHEARSAL, rehearse, type Rehearsal } from './skill-rehearsal.ts';

const ARENA = {
  cell: 4,
  seed: 24,
  maxScale: 1.1,
  sweep: 1.6,
  spinSpeed: 3.8,
} as const;

const floors: WeakMap<Content, Content> = new WeakMap<Content, Content>();

function emptyFloor(content: Content): Content {
  const known: Content | undefined = floors.get(content);
  if (known !== undefined) return known;
  const base: ZoneDef = startZone(content);
  const tile: string | undefined = Object.keys(base.floors)[0];
  if (tile === undefined) throw new Error('A skill preview needs a walkable floor');
  const count: number = REHEARSAL.mid * 2 / ARENA.cell;
  const zone: ZoneDef = {
    ...base, tiles: Array.from({ length: count }, (): string => tile.repeat(count)),
    playerStart: { x: REHEARSAL.mid, z: REHEARSAL.mid }, cellSize: ARENA.cell, terrain: null, floorHeight: 0,
    props: [], walls: null, outside: null, drifts: [], triggers: [], scatter: [], exits: [], checkpoints: [], waypoint: null,
    packs: [], packReturn: null, surge: null, npcs: [], scenes: [], voices: [], moments: null, flash: null, void: null,
  };
  const zones: Map<string, ZoneDef> = new Map(content.zones);
  zones.set(zone.id, zone);
  const staged: Content = { ...content, zones };
  floors.set(content, staged);
  return staged;
}

export function previewMonster(content: Content): MonsterDef {
  const enemy: MonsterDef | undefined = [...content.monsters.values()].find((def: MonsterDef): boolean =>
    def.boss === null && def.guard === null && def.dormant === null && def.summon === null && def.rank === null &&
    def.behaviour.type !== 'fixed' && def.scale <= ARENA.maxScale && def.scalesLife && regardOf(content, PLAYER_SIDE, def.faction) === 'hostile');
  if (enemy === undefined) throw new Error('No ordinary hostile target available');
  return enemy;
}

export interface EncounterOptions {
  readonly targets: 'single' | 'group';
  readonly allocated?: readonly string[];
  readonly stats?: StatBlock;
}

export interface SkillEncounter {
  readonly world: World;
  readonly plan: Rehearsal;
  readonly elapsed: number;
  step(dt: number): void;
}

function direct(hero: PlayerState, plan: Rehearsal, elapsed: number, world: World): void {
  if (hero.action === null) return;
  if (elapsed >= plan.release) {
    hero.held = [];
    if (hero.action.skill.press?.type === 'travel') endTravel(world, hero, hero.action);
    return;
  }
  if (plan.spins) {
    const angle: number = elapsed * ARENA.spinSpeed;
    const radius: number = REHEARSAL.spinStride + MOMENTUM.arrive;
    aimGlide(hero, { x: plan.origin.x + Math.sin(angle) * radius, z: plan.origin.z - Math.cos(angle) * radius });
  } else if (plan.skill.trail?.from === 'aim') {
    steerAction(world, hero, { x: plan.origin.x + plan.aim.x, z: plan.origin.z + plan.aim.z + ARENA.sweep * Math.sin(elapsed * ARENA.spinSpeed) });
  }
}

function react(world: World, monster: MonsterState, dt: number): void {
  const scaled: number = dt * timeScaleOf(world, monster);
  monster.motion = 'still';
  stepKnock(world.grid, monster, scaled);
  if (monster.alive) {
    stepTimers(monster, scaled, dt);
    stepRecovery(world, monster, dt);
  } else monster.deadTime += scaled;
}

export function createSkillEncounter(content: Content, source: PlayerState, skill: SkillDef, options: EncounterOptions, landing?: ReadonlyVec2): SkillEncounter {
  const world: World = createWorld(emptyFloor(content), { seed: ARENA.seed, save: null, hero: source.hero, opening: false });
  const hero: PlayerState = world.player;
  hero.hero = source.hero;
  hero.level = source.level;
  hero.equipped = structuredClone(source.equipped);
  hero.allocated = [...(options.allocated ?? source.allocated)];
  hero.company = structuredClone(source.company);
  hero.flags = { ...source.flags };
  hero.changes = { ...source.changes };
  hero.bar = [skill.id];
  refreshPlayer(world);
  const build: StatBlock = structuredClone(options.stats ?? (options.allocated === undefined ? source.stats : hero.stats));
  hero.stats = build;
  hero.skills = [skill];
  hero.mana = hero.stats.maxMana;
  hero.maxLife = hero.life = hero.stats.maxLife;
  const plan: Rehearsal = rehearse(skill, effectiveAttackSpeed(hero.stats), landing);
  hero.pos = { ...plan.origin };
  hero.facing = plan.angle;
  const def: MonsterDef = previewMonster(content);
  for (const spot of options.targets === 'single' ? plan.spots.slice(0, 1) : plan.spots) {
    const target: MonsterState = spawnMonster(world, def, world.nextPackId, spot, { level: hero.level, scatter: 0, revived: false, summonerId: null });
    target.spawnTime = 0;
    target.facing = facingOf({ x: hero.pos.x - target.pos.x, z: hero.pos.z - target.pos.z });
  }
  world.events = [];
  let elapsed: number = -REHEARSAL.start;
  const starts: Map<ActorState, Vec2> = new Map<ActorState, Vec2>();
  const strides: Map<ActorState, Vec2> = new Map<ActorState, Vec2>();
  return {
    world, plan,
    get elapsed(): number { return elapsed; },
    step(dt: number): void {
      world.events = [];
      world.time += dt;
      const previous: number = elapsed;
      elapsed += dt;
      if (previous < 0 && elapsed >= 0) {
        hero.held = [0];
        startSkill(world, hero, skill, plan.aim, 0);
      }
      direct(hero, plan, elapsed, world);
      const before: Vec2 = { ...hero.pos };
      stepPlayer(world, hero, dt);
      starts.set(hero, before);
      strides.set(hero, strideOf(hero, before));
      stepPowerState(hero.powers, dt);
      stepStances(world.content, hero);
      for (const target of world.monsters) {
        const from: Vec2 = { ...target.pos };
        react(world, target, dt);
        starts.set(target, from);
        strides.set(target, strideOf(target, from));
      }
      separateActors(world, dt, strides);
      stepProjectiles(world, dt);
      stepHazards(world, dt);
      stepEchoes(world, dt);
      stepMinions(world, dt, strikeFrom);
      stepAreas(world, dt);
      stepHeat(world);
      stepBurns(world, dt);
      settleGaits(starts, dt);
      stepChannelTrails(world);
      endChannels(world);
      if (hero.stats !== build || hero.skills[0] !== skill) {
        hero.stats = build;
        hero.maxLife = build.maxLife;
        hero.skills = [skill];
      }
    },
  };
}
