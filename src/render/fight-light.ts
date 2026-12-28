import regions from '../../data/regions.json' with { type: 'json' };
import { regionSources } from '../../sim/content/regions.ts';
import raw from '../../data/fight-light.json' with { type: 'json' };
import type { Color, Object3D, Vector3 } from 'three';
import type { SkillDef } from '../../sim/content/types.ts';
import type { Fields } from '../../sim/content/read.ts';
import { colour, ContentError, each, fields, flag, text, textList } from '../../sim/content/read.ts';
import type { Vec2 } from '../../sim/math.ts';
import { momentOfEcho } from '../../sim/world/moments.ts';
import type { MonsterState, World, WorldEvent } from '../../sim/world/types.ts';
import { heft } from './effect-kit.ts';
import type { GroundLight } from './ground-light.ts';
import { createGroundLight, GROUND_LIGHT } from './ground-light.ts';
import type { BurstOptions } from './particles.ts';
import { floorUp } from './terrain-lift.ts';

export const FIGHT_LIGHT = {
  glowRadius: 0.9,
  glowPerBody: 1.4,
  glowWidth: 0.5,
  glowWobble: 0.32,
  glowHollow: 0.25,
  glowGrain: 0.65,
  glowLift: GROUND_LIGHT.height + 0.025,
  glowPeak: 0.1,
  glowCurve: 1.6,
  glowFlare: 0.22,
  glowFade: 0.3,
  glowSettle: 0.22,
  glowRange: 26,
  glowShortest: 0.25,
  moteCount: 5,
  moteHeight: 1.1,
  releaseLight: 30,
  releaseLeast: 3,
  releaseHeight: 1.6,
  strikeHeight: 0.55,
  strikeArc: 0.4,
  strikeNova: 0.5,
  strikeClose: 2.5,
  strikeFar: 1.5,
  handAhead: 0.5,
  releaseSparks: 12,
  releaseRange: 24,
  fallLight: 22,
  fallBossLight: 38,
  fallHeight: 1.4,
  fallSparks: 6,
  fallShade: 1.5,
  fallRange: 26,
} as const;

export const FIGHT_GLOWS = {
  desktop: 6,
  mobile: 3,
} as const;

export interface FightPalette {
  readonly id: string;
  readonly zones: readonly string[];
  readonly windup: string;
  readonly strike: string;
  readonly spark: string;
  readonly fall: string;
  readonly shade: boolean;
}

export interface FightLightData {
  readonly fallback: FightPalette;
  readonly palettes: readonly FightPalette[];
  readonly echoes?: FightPalette;
}

function palette(value: unknown, where: string): FightPalette {
  const source: Fields = fields(value, where);
  return {
    id: text(source, 'id', where),
    zones: textList(source, 'zones', where),
    windup: colour(source, 'windup', where),
    strike: colour(source, 'strike', where),
    spark: colour(source, 'spark', where),
    fall: colour(source, 'fall', where),
    shade: flag(source, 'shade', where),
  };
}

export function readFightLight(value: unknown, where: string = 'fight-light'): FightLightData {
  const source: Fields = fields(value, where);
  const palettes: FightPalette[] = each(source['palettes'], `${where}.palettes`, palette);
  const named = (field: 'fallback' | 'echoes'): FightPalette => {
    const wanted: string = text(source, field, where);
    const found: FightPalette | undefined = palettes.find((entry: FightPalette): boolean => entry.id === wanted);
    if (found === undefined) throw new ContentError(`${where}.${field}`, `no palette is called ${wanted}`);
    return found;
  };
  const fallback: FightPalette = named('fallback');
  const claimed: Map<string, string> = new Map<string, string>();
  for (const entry of palettes) {
    for (const zone of entry.zones) {
      const earlier: string | undefined = claimed.get(zone);
      if (earlier !== undefined) throw new ContentError(`${where}.palettes`, `zone ${zone} is in both ${earlier} and ${entry.id}`);
      claimed.set(zone, entry.id);
    }
  }
  return source['echoes'] === undefined ? { fallback, palettes } : { fallback, palettes, echoes: named('echoes') };
}

export const FIGHT_LIGHTS: FightLightData = readFightLight(raw);

const REGION_SOURCES: ReadonlyMap<string, string> = regionSources(regions);

export function paletteFor(data: FightLightData, zone: string): FightPalette {
  return data.palettes.find((entry: FightPalette): boolean => entry.zones.includes(REGION_SOURCES.get(zone) ?? zone)) ?? data.fallback;
}

function smooth(t: number): number {
  const clamped: number = Math.min(1, Math.max(0, t));
  return clamped * clamped * (3 - 2 * clamped);
}

export function windupGlow(age: number, windup: number): number {
  return FIGHT_LIGHT.glowPeak * Math.pow(smooth(age / Math.max(FIGHT_LIGHT.glowShortest, windup)), FIGHT_LIGHT.glowCurve);
}

export function releaseGlow(since: number, from: number): number {
  const flare: number = from * (1 + FIGHT_LIGHT.glowFlare);
  return flare * (1 - smooth(since / FIGHT_LIGHT.glowFade));
}

export function settleGlow(since: number, from: number): number {
  return from * (1 - smooth(since / FIGHT_LIGHT.glowSettle));
}

export function releaseStrength(skill: SkillDef): number {
  return FIGHT_LIGHT.releaseLight * skill.vfx.light * heft(skill.shake);
}

export interface StrikeSpot {
  readonly ahead: number;
  readonly height: number;
}

export function strikeSpot({ delivery }: Pick<SkillDef, 'delivery'>): StrikeSpot {
  if (delivery.type === 'arc') return { ahead: Math.min(FIGHT_LIGHT.strikeFar, delivery.reach * FIGHT_LIGHT.strikeArc), height: FIGHT_LIGHT.strikeHeight };
  if (delivery.type === 'area') return { ahead: Math.min(FIGHT_LIGHT.strikeFar, delivery.range + delivery.radius), height: FIGHT_LIGHT.strikeHeight };
  if (delivery.type === 'nova' && delivery.radius <= FIGHT_LIGHT.strikeClose) return { ahead: delivery.radius * FIGHT_LIGHT.strikeNova, height: FIGHT_LIGHT.strikeHeight };
  return { ahead: delivery.type === 'projectile' ? FIGHT_LIGHT.handAhead : 0, height: FIGHT_LIGHT.releaseHeight };
}

export function glowRadius(monster: Pick<MonsterState, 'radius'>): number {
  return FIGHT_LIGHT.glowRadius + monster.radius * FIGHT_LIGHT.glowPerBody;
}

export interface FightLightDeps {
  readonly parent: Object3D;
  readonly flash: (x: number, y: number, z: number, color: Color, intensity: number) => void;
  readonly spray: (x: number, y: number, z: number, color: Color, count: number, overrides: Partial<BurstOptions>) => void;
  readonly shade: (x: number, z: number, radius: number) => void;
  readonly colorOf: (hex: string) => Color;
  readonly glows: () => number;
}

export interface FightLight {
  windup(monster: MonsterState, skill: SkillDef, windup: number, world: World): void;
  release(event: Extract<WorldEvent, { type: 'skill_impact' }>, world: World, palm?: Vector3 | null): void;
  cancel(owner: number): void;
  fall(event: Extract<WorldEvent, { type: 'death' }>, world: World): void;
  update(dt: number, world: World): void;
  clear(): void;
  readonly active: number;
}

type GlowPhase = { readonly kind: 'rising' } | { readonly kind: 'released'; since: number; readonly from: number } | { readonly kind: 'settling'; since: number; readonly from: number };

interface Glow {
  readonly owner: number;
  readonly light: GroundLight;
  readonly windup: number;
  age: number;
  shown: number;
  phase: GlowPhase;
}

const MOTES: Partial<BurstOptions> = { speed: { min: 0.1, max: 0.6 }, lift: { min: 0.6, max: 1.8 }, size: { min: 0.14, max: 0.3 }, gravity: -0.8, drag: 1.6, jitter: 0.45 };
const SPARKS: Partial<BurstOptions> = { speed: { min: 2.5, max: 8 }, lift: { min: 1, max: 5 }, life: { min: 0.18, max: 0.45 }, size: { min: 0.12, max: 0.28 }, gravity: 9, drag: 2.2, jitter: 0.4 };
const EMBERS: Partial<BurstOptions> = { speed: { min: 0.4, max: 2.2 }, lift: { min: 1.6, max: 4.4 }, life: { min: 0.4, max: 0.9 }, size: { min: 0.14, max: 0.3 }, gravity: -1, drag: 1.4, jitter: 0.5 };

function reach(a: Vec2, b: Vec2): number {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

function ownerAt(world: World, owner: number): Vec2 | null {
  return world.monsters.find((candidate: MonsterState): boolean => candidate.id === owner)?.pos ?? null;
}

function rising(glow: Glow): boolean {
  return glow.phase.kind === 'rising';
}

export function createFightLight(deps: FightLightDeps, data: FightLightData = FIGHT_LIGHTS): FightLight {
  const glows: Glow[] = [];
  let zone: string = '';
  let shown: FightPalette = data.fallback;

  const paletteOf = (world: World, actorId: number): FightPalette => {
    if (data.echoes !== undefined && momentOfEcho(world, actorId) !== null) return data.echoes;
    if (world.zone.id !== zone) {
      zone = world.zone.id;
      shown = paletteFor(data, zone);
    }
    return shown;
  };

  const settle = (glow: Glow): void => {
    if (glow.phase.kind === 'settling') return;
    glow.phase = { kind: 'settling', since: 0, from: glow.shown };
  };

  const room = (world: World, at: Vec2): boolean => {
    const live: Glow[] = glows.filter(rising);
    if (live.length < deps.glows()) return true;
    let farthest: Glow | null = null;
    let farthestReach: number = reach(at, world.player.pos);
    for (const glow of live) {
      const pos: Vec2 | null = ownerAt(world, glow.owner);
      const distance: number = pos === null ? Number.POSITIVE_INFINITY : reach(pos, world.player.pos);
      if (distance > farthestReach) {
        farthest = glow;
        farthestReach = distance;
      }
    }
    if (farthest === null) return false;
    settle(farthest);
    return true;
  };

  return {
    get active(): number {
      return glows.length;
    },
    windup(monster: MonsterState, skill: SkillDef, windup: number, world: World): void {
      if (windup <= 0 || reach(monster.pos, world.player.pos) > FIGHT_LIGHT.glowRange) return;
      for (const glow of glows) if (glow.owner === monster.id) settle(glow);
      if (!room(world, monster.pos)) return;
      const look: FightPalette = paletteOf(world, monster.id);
      const color: Color = deps.colorOf(look.windup);
      const radius: number = glowRadius(monster);
      const light: GroundLight = createGroundLight(color, { kind: 'round', radius, inner: 0, arc: Math.PI * 2 }, { fill: 1, band: 0, width: radius * FIGHT_LIGHT.glowWidth, wobble: radius * FIGHT_LIGHT.glowWobble, hollow: FIGHT_LIGHT.glowHollow, grain: FIGHT_LIGHT.glowGrain });
      light.mesh.position.set(monster.pos.x, floorUp(monster.pos.x, FIGHT_LIGHT.glowLift, monster.pos.z), monster.pos.z);
      light.pose(0, world.time);
      deps.parent.add(light.mesh);
      glows.push({ owner: monster.id, light, windup, age: 0, shown: 0, phase: { kind: 'rising' } });
      if (heft(skill.shake) > 0) deps.spray(monster.pos.x, FIGHT_LIGHT.moteHeight, monster.pos.z, deps.colorOf(look.spark), FIGHT_LIGHT.moteCount, { ...MOTES, life: { min: windup * 0.5, max: windup } });
    },
    release(event: Extract<WorldEvent, { type: 'skill_impact' }>, world: World, palm: Vector3 | null = null): void {
      for (const glow of glows) if (glow.owner === event.actorId && rising(glow)) glow.phase = { kind: 'released', since: 0, from: glow.shown };
      if (event.echo || event.team !== 'monster') return;
      const strength: number = releaseStrength(event.skill);
      if (strength < FIGHT_LIGHT.releaseLeast || reach(event.origin, world.player.pos) > FIGHT_LIGHT.releaseRange) return;
      const look: FightPalette = paletteOf(world, event.actorId);
      const { ahead, height }: StrikeSpot = strikeSpot(event.skill);
      const x: number = palm?.x ?? event.origin.x + event.direction.x * ahead;
      const z: number = palm?.z ?? event.origin.z + event.direction.z * ahead;
      deps.flash(x, palm?.y ?? height, z, deps.colorOf(look.strike), strength);
      deps.spray(x, palm?.y ?? height * 0.6, z, deps.colorOf(look.spark), Math.round(FIGHT_LIGHT.releaseSparks * heft(event.skill.shake)), { ...SPARKS, dirX: event.direction.x, dirZ: event.direction.z, spread: 1.6 });
    },
    cancel(owner: number): void {
      for (const glow of glows) if (glow.owner === owner) settle(glow);
    },
    fall(event: Extract<WorldEvent, { type: 'death' }>, world: World): void {
      for (const glow of glows) if (glow.owner === event.actorId) settle(glow);
      if (event.team !== 'monster' || reach(event.pos, world.player.pos) > FIGHT_LIGHT.fallRange) return;
      const look: FightPalette = paletteOf(world, event.actorId);
      const monster: MonsterState | undefined = world.monsters.find((candidate: MonsterState): boolean => candidate.id === event.actorId);
      const radius: number = monster === undefined ? FIGHT_LIGHT.glowRadius : glowRadius(monster);
      deps.spray(event.pos.x, FIGHT_LIGHT.fallHeight * 0.5, event.pos.z, deps.colorOf(look.spark), FIGHT_LIGHT.fallSparks, EMBERS);
      if (look.shade) deps.shade(event.pos.x, event.pos.z, radius * FIGHT_LIGHT.fallShade);
      if (monster === undefined) return;
      const boss: boolean = monster.def.boss !== null;
      if (!boss && monster.def.mods.length === 0) return;
      deps.flash(event.pos.x, FIGHT_LIGHT.fallHeight, event.pos.z, deps.colorOf(look.fall), boss ? FIGHT_LIGHT.fallBossLight : FIGHT_LIGHT.fallLight);
    },
    update(dt: number, world: World): void {
      for (let index: number = glows.length - 1; index >= 0; index -= 1) {
        const glow: Glow | undefined = glows[index];
        if (glow === undefined) continue;
        glow.age += dt;
        const pos: Vec2 | null = ownerAt(world, glow.owner);
        if (pos === null) settle(glow);
        else glow.light.mesh.position.set(pos.x, floorUp(pos.x, FIGHT_LIGHT.glowLift, pos.z), pos.z);
        const phase: GlowPhase = glow.phase;
        let done: boolean = false;
        switch (phase.kind) {
          case 'rising':
            glow.shown = windupGlow(glow.age, glow.windup);
            if (glow.age > glow.windup + FIGHT_LIGHT.glowFade) settle(glow);
            break;
          case 'released':
            phase.since += dt;
            glow.shown = releaseGlow(phase.since, phase.from);
            done = phase.since >= FIGHT_LIGHT.glowFade;
            break;
          case 'settling':
            phase.since += dt;
            glow.shown = settleGlow(phase.since, phase.from);
            done = phase.since >= FIGHT_LIGHT.glowSettle;
            break;
        }
        glow.light.pose(glow.shown, world.time);
        if (!done) continue;
        glow.light.dispose();
        glows.splice(index, 1);
      }
    },
    clear(): void {
      for (const glow of glows) glow.light.dispose();
      glows.length = 0;
    },
  };
}
