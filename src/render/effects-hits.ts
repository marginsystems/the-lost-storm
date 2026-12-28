import { Color, type Object3D, type Vector3 } from 'three';
import type { Delivery } from '../../sim/content/types.ts';
import type { Vec2 } from '../../sim/math.ts';
import type { MonsterState, World, WorldEvent } from '../../sim/world/types.ts';
import type { EffectKit } from './effect-kit.ts';
import type { FlashLights } from './flash-lights.ts';
import { heft, KIT } from './effect-kit.ts';
import type { BurstOptions } from './particles.ts';
import { DUST } from './effects-palette.ts';
import { deathElementOf } from './death-bursts.ts';
import type { GroundStains, StainLook } from './ground-stains.ts';
import { CHAR, CRACKS, createGroundStains, FALLEN_POOL, GROUND_STAINS, stainOf } from './ground-stains.ts';
import { landingTreads, takeTreads, type Tread, treadMotes, wetFloor } from './heavy-tread.ts';
import { disturbWater, WAKE } from './rain-steps.ts';
import { GLOW_CLOCK } from './surface-glow.ts';
import type { BladeImpact } from './blade-impact.ts';
import type { Contact } from './hit-matter.ts';
import { floorUp } from './terrain-lift.ts';
import type { HitBurst } from './hit-burst.ts';
import { landingSpray } from './impact-spray.ts';
import { shakeMotes, takeShakes } from './notice-shake.ts';
import type { RootHolds } from './root-hold.ts';
import { createRootHolds } from './root-hold.ts';
import type { ShotLanding } from './shot-dust.ts';
import { landingMotes, looseMotes } from './shot-dust.ts';
import { type Slam, slamMotes, slamOf } from './slam-matter.ts';
import { type Matter, matterOf } from './struck-matter.ts';

export const HITS = {
  heftReach: 0.35,
  heftGround: 0.3,
  heftAhead: 0.25,
  heftDust: 8,
  critLight: 22,
  plateCritLight: 5.5,
  critHeight: 3.4,
  steel: { intensity: 5.1, decay: 22, bounce: { color: '#ffd590', radius: 4.7, gain: 4.8 } },
  killWeight: 0.6,
} as const;

const STEEL = new Color(HITS.steel.bounce.color);

export type DamageEvent = Extract<WorldEvent, { type: 'damage' }>;

export type ImpactEvent = Extract<WorldEvent, { type: 'skill_impact' }>;

export interface HitKit {
  readonly bladeImpact?: BladeImpact | null;
  readonly kit: EffectKit;
  readonly spray: (x: number, y: number, z: number, color: Color, count: number, overrides: Partial<BurstOptions>) => void;
  readonly flashes: FlashLights;
  readonly reduced: () => boolean;
  readonly parent: Object3D;
  readonly burst: HitBurst;
  readonly density: () => number;
}

export interface HitSparks {
  heftReach(weight: number): number;
  thump(origin: Vec2, direction: Vec2, reach: number, weight: number, color: Color): void;
  flash(event: DamageEvent, color: Color): void;
  struck(event: DamageEvent, color: Color, material: Matter, girth?: number): void;
  slam(event: ImpactEvent, world: World, color: Color): boolean;
  loosed(origin: Vec2, direction: Vec2): void;
  landed(this: void, shot: ShotLanding): void;
  char(x: number, z: number, radius: number): void;
  update(dt: number, world: World): void;
  clear(): void;
}

export function strikesAround(delivery: Delivery): boolean {
  return delivery.type === 'arc' || (delivery.type === 'area' && delivery.pushForward);
}

interface PendingCut {
  readonly source: number;
  readonly target: number;
  readonly sparks: Contact;
  readonly color: Color;
}

export function createHitSparks({ kit, bladeImpact, spray, flashes, reduced, parent, burst, density }: HitKit): HitSparks {
  const pending: PendingCut[] = [];
  const strike = (sparks: Contact, color: Color): void => {
    burst.strike(sparks, density());
    if (sparks.contact && sparks.material === 'armour' && !reduced()) {
      const { x, y, z } = sparks.contact;
      const steel = HITS.steel;
      flashes.flash(x, y, z, STEEL, sparks.crit ? HITS.plateCritLight : steel.intensity, KIT.flashRise, steel.decay, steel.bounce);
    } else if (sparks.crit) {
      const at = sparks.contact ?? { x: sparks.x, y: HITS.critHeight, z: sparks.z };
      flashes.flash(at.x, at.y, at.z, color, sparks.material === 'armour' ? HITS.plateCritLight : HITS.critLight, KIT.flashRise);
    }
  };
  const holds: RootHolds = createRootHolds(parent, burst.scatter, density);
  const stains: GroundStains = createGroundStains(parent);
  const stain = (event: DamageEvent, dirX: number, dirZ: number, weight: number, material: Matter): void => {
    const look: StainLook | null = stainOf(material, event.killed, deathElementOf(event));
    if (look === null || (!event.killed && !event.crit && weight < GROUND_STAINS.hitFrom)) return;
    const ahead: number = event.killed ? GROUND_STAINS.killAhead : GROUND_STAINS.hitAhead;
    stains.lay(look, {
      x: event.pos.x + dirX * ahead,
      z: event.pos.z + dirZ * ahead,
      dirX,
      dirZ,
      radius: event.killed ? GROUND_STAINS.killReach : GROUND_STAINS.hitReach,
      strength: event.killed ? 1 : GROUND_STAINS.hitStrength,
      wait: GROUND_STAINS.wait,
    });
  };
  const tread = (foot: Tread, world: World): void => {
    disturbWater(world.zone, foot.x, foot.z, foot.dirX, foot.dirZ, GLOW_CLOCK.value, WAKE.heavy);
    burst.scatter(foot.x, foot.z, treadMotes(foot, wetFloor(world), density(), Math.random));
  };
  return {
    heftReach(weight: number): number {
      return 1 + HITS.heftReach * weight;
    },
    thump(origin: Vec2, direction: Vec2, reach: number, weight: number, color: Color): void {
      const aheadX: number = origin.x + direction.x * reach * HITS.heftAhead;
      const aheadZ: number = origin.z + direction.z * reach * HITS.heftAhead;
      kit.ground(aheadX, aheadZ, reach * HITS.heftGround * weight, color);
      spray(aheadX, 0.2, aheadZ, DUST, Math.round(HITS.heftDust * weight), { dirX: direction.x, dirZ: direction.z, spread: 1.6, speed: { min: 1, max: 3.5 }, lift: { min: 0.3, max: 1.4 }, life: { min: 0.35, max: 0.7 }, size: { min: 0.6, max: 1.3 }, gravity: 0.4, drag: 2.6, jitter: 0.5 });
    },
    flash(event: DamageEvent, color: Color): void {
      const struck = event.skill.vfx.impact;
      if (struck !== null && strikesAround(event.skill.delivery)) kit.glow(event.pos.x, event.pos.z, color, struck.flash, event.skill.vfx.light, event.direction);
    },
    struck(event: DamageEvent, skillColor: Color, material: Matter, girth: number = 0): void {
      if (event.skill.root > 0 && event.targetTeam === 'player') holds.seize(event.targetId, skillColor);
      const { x, z } = event.direction;
      const length: number = Math.hypot(x, z);
      const weight: number = Math.max(heft(event.skill.shake), event.killed ? HITS.killWeight : 0);
      const dirX: number = length > 0 ? x / length : 0;
      const dirZ: number = length > 0 ? z / length : 1;
      stain(event, dirX, dirZ, weight, material);
      if (event.killed && event.targetTeam === 'player') stains.lay(FALLEN_POOL, { x: event.pos.x, z: event.pos.z, dirX, dirZ, radius: GROUND_STAINS.fallReach, strength: 1, wait: GROUND_STAINS.fallWait });
      const sparks: Contact = { x: event.pos.x, z: event.pos.z, dirX, dirZ, material, weight, crit: event.crit, tint: skillColor.getHex(), girth };
      if (bladeImpact && !event.burn && event.skill.delivery.type === 'arc') pending.push({ source: event.sourceId, target: event.targetId, sparks, color: skillColor });
      else strike(sparks, skillColor);
    },
    slam(event: ImpactEvent, world: World, color: Color): boolean {
      if (event.echo || event.team !== 'monster') return false;
      const striker: MonsterState | undefined = world.monsters.find((monster: MonsterState): boolean => monster.id === event.actorId);
      const down: Slam | null = striker === undefined ? null : slamOf(striker, event.skill, event.origin, event.direction);
      let splashed: boolean = false;
      if (event.skill.leap !== null && wetFloor(world)) {
        const drops = landingSpray(world.zone, event.origin, event.direction, color.getHex(), GLOW_CLOCK.value, density(), Math.random);
        splashed = drops.length > 0;
        if (splashed) burst.scatter(event.origin.x, event.origin.z, drops);
      }
      if (down !== null) {
        if (!splashed) {
          disturbWater(world.zone, down.x, down.z, down.dirX, down.dirZ, GLOW_CLOCK.value, WAKE.impact);
          burst.scatter(down.x, down.z, slamMotes(down, density(), Math.random));
        }
        for (const crack of down.cracks) stains.lay(CRACKS, { ...crack, dirX: down.dirX, dirZ: down.dirZ, strength: 1 });
      } else if (!splashed && event.skill.leap !== null) {
        for (const foot of landingTreads(event.origin, event.direction)) tread(foot, world);
      }
      return splashed;
    },
    loosed(origin: Vec2, direction: Vec2): void {
      burst.scatter(origin.x, origin.z, looseMotes(origin, direction, density(), Math.random));
    },
    landed(shot: ShotLanding): void {
      burst.scatter(shot.x, shot.z, landingMotes(shot, density(), Math.random));
    },
    char(x: number, z: number, radius: number): void {
      const turn: number = Math.random() * Math.PI * 2;
      const reach: number = Math.min(GROUND_STAINS.charMost, Math.max(GROUND_STAINS.charLeast, radius * GROUND_STAINS.charReach));
      stains.lay(CHAR, { x, z, dirX: Math.sin(turn), dirZ: Math.cos(turn), radius: reach, strength: 1, wait: GROUND_STAINS.charWait });
    },
    update(dt: number, world: World): void {
      for (const { source, target, sparks, color } of pending) {
        const tip: Vector3 | null = bladeImpact?.(source, target) ?? null;
        if (tip === null) strike(sparks, color);
        else {
          const y: number = tip.y - floorUp(tip.x, world.zone.floorHeight, tip.z);
          strike({ ...sparks, x: tip.x, z: tip.z, contact: { x: tip.x, y, z: tip.z } }, color);
        }
      }
      pending.length = 0;
      for (const foot of takeTreads()) tread(foot, world);
      for (const beat of takeShakes()) burst.scatter(beat.monster.pos.x, beat.monster.pos.z, shakeMotes(beat, matterOf(world, beat.monster.id, 'flesh'), wetFloor(world), density(), Math.random));
      burst.update(dt);
      stains.update(dt);
      holds.update(dt, world);
    },
    clear(): void {
      pending.length = 0;
      burst.clear();
      stains.clear();
      holds.clear();
    },
  };
}
