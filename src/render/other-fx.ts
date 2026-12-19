import type { Scene } from 'three';
import { Color } from 'three';
import type { Content, SkillDef } from '../../sim/content/types.ts';
import type { MinionState } from '../../sim/world/minion-types.ts';
import { stepMinions } from '../../sim/world/minions.ts';
import { heroOf } from '../../sim/hero.ts';
import type { Vec2 } from '../../sim/math.ts';
import { isSolid } from '../../sim/nav/grid.ts';
import { sameFloor } from '../../sim/world/floors.ts';
import { SKILLS } from '../../sim/world/skills.ts';
import type { ActionState, AreaState, Offence, PlayerState, ProjectileState, World, WorldEvent } from '../../sim/world/types.ts';
import type { HideoutFxPayload } from '../hideout/fx-protocol.ts';
import type { Effects } from './effects.ts';
import { createGroundLight, flare, GROUND_LIGHT, spread } from './ground-light.ts';
import type { GroundLight } from './ground-light.ts';
import { footfallAt } from './hero-footfall.ts';
import type { ChargeCue } from './other-action.ts';
import type { BurstOptions, ParticleSystem } from './particles.ts';
import { floorUp } from './terrain-lift.ts';

export const OTHER_FX = {
  actorIdBase: -1000,
  entityIdBase: -100_000,
  maxProjectiles: 48,
  maxProjectilesPerPlayer: 12,
  maxAreas: 64,
  maxMinions: 64,
  maxAreasPerPlayer: 20,
  maxPortals: 16,
  stepEvery: 1.65,
  footMinSpeed: 0.4,
  chargeEvery: 0.05,
  chargeMotes: 2,
  chargeReach: 1.4,
  chargeHeight: 1.9,
  portalRadius: 1.9,
  portalDuration: 0.65,
  portalGlow: 0.9,
  portalFill: 0.22,
  portalWidth: 0.24,
  portalWobble: 0.14,
  portalMotes: 24,
  portalLift: 0.5,
} as const;

const PORTAL_COLOR: Color = new Color(0x9b6cff);
const PORTAL_SPRAY: Omit<BurstOptions, 'x' | 'y' | 'z' | 'count' | 'color' | 'dirX' | 'dirZ' | 'spread'> = { speed: { min: 0.6, max: 2.6 }, lift: { min: 1.6, max: 5 }, life: { min: 0.4, max: 0.85 }, size: { min: 0.18, max: 0.42 }, gravity: -0.6, drag: 1.4, jitter: 0.6 };

export interface OtherFxPose {
  readonly hero?: string | null;
  readonly x: number;
  readonly z: number;
  readonly facing: number;
  readonly moving: boolean;
  readonly speed: number;
  readonly action: ActionState | null;
  readonly charging: ChargeCue | null;
}

export interface OtherFxDeps {
  readonly scene: Scene;
  readonly content: Content;
  readonly effects: Pick<Effects, 'handle'>;
  readonly particles: ParticleSystem;
  readonly reducedMotion?: () => boolean;
}

export interface OtherFx {
  syncPose(id: string, pose: OtherFxPose, world: World): PlayerState;
  apply(id: string, fx: HideoutFxPayload, world: World): void;
  step(dt: number, world: World): void;
  forget(id: string, world: World | null): void;
  clear(world: World | null): void;
  fxWorld(world: World): World;
  stats(): { readonly actors: number; readonly projectiles: number; readonly areas: number; readonly portals: number };
}

interface RemotePeer {
  readonly id: string;
  readonly actor: PlayerState;
  charging: ChargeCue | null;
  chargeTimer: number;
  stepAccum: number;
  lastX: number;
  lastZ: number;
}

interface PortalBurst {
  readonly ring: GroundLight;
  age: number;
}

function unitDir(x: number, z: number): Vec2 {
  const length: number = Math.hypot(x, z);
  return length < 1e-4 ? { x: 0, z: 1 } : { x: x / length, z: z / length };
}

function cosmeticOffence(sourceId: number, from: Vec2): Offence {
  return { sourceId, team: 'player', faction: null, damageMin: 0, damageMax: 0, damagePercent: 0, critChance: 0, critMultiplier: 1, from };
}

function scaleImpactSkill(skill: SkillDef, scale: number | undefined): SkillDef {
  if (scale === undefined || Math.abs(scale - 1) < 0.01) return skill;
  if (skill.delivery.type === 'nova') return { ...skill, delivery: { ...skill.delivery, radius: skill.delivery.radius * scale } };
  if (skill.delivery.type === 'arc') return { ...skill, delivery: { ...skill.delivery, reach: skill.delivery.reach * scale } };
  return skill;
}

function scaleAreaSkill(skill: SkillDef, scale: number | undefined, duration: number): SkillDef | null {
  if (skill.delivery.type !== 'area') return null;
  const radius: number = scale === undefined ? skill.delivery.radius : skill.delivery.radius * scale;
  return { ...skill, delivery: { ...skill.delivery, radius, duration } };
}

function makeRemoteHero(actorId: number, pose: OtherFxPose, template: PlayerState): PlayerState {
  return {
    ...template,
    id: actorId,
    pos: { x: pose.x, z: pose.z },
    facing: pose.facing,
    knock: { x: 0, z: 0 },
    action: pose.action,
    pivot: null,
    cooldowns: {},
    stagger: 0,
    interrupts: 0,
    combo: null,
    root: 0,
    rootGrace: 0,
    knockGrace: 0,
    tempo: 0,
    tempoTime: 0,
    brand: null,
    burn: null,
    alive: true,
    deadTime: 0,
    moving: pose.moving,
    motion: pose.moving ? 'stride' : 'still',
    gait: pose.speed,
    invulnerable: 0,
    powers: { buffs: [], empowers: [], cooldowns: {}, counts: {}, stances: [] },
    momentum: { skill: null, value: 0.6, quiet: 0 },
    death: null,
  };
}

export function createOtherFx(deps: OtherFxDeps): OtherFx {
  const { scene, content, effects, particles } = deps;
  const reducedMotion = (): boolean => deps.reducedMotion?.() ?? false;
  const peers: Map<string, RemotePeer> = new Map<string, RemotePeer>();
  const projectiles: ProjectileState[] = [];
  const areas: AreaState[] = [];
  let minions: MinionState[] = [];
  const portals: PortalBurst[] = [];
  const colors: Map<string, Color> = new Map<string, Color>();
  let nextActorId: number = OTHER_FX.actorIdBase;
  let nextEntityId: number = OTHER_FX.entityIdBase;

  const colorOf = (hex: string): Color => {
    const cached: Color | undefined = colors.get(hex);
    if (cached !== undefined) return cached;
    const created: Color = new Color(hex);
    colors.set(hex, created);
    return created;
  };

  const viewOf = (world: World): World => {
    if (peers.size === 0 && projectiles.length === 0 && areas.length === 0) return world;
    const extraHeroes: PlayerState[] = [];
    for (const peer of peers.values()) extraHeroes.push(peer.actor);
    return {
      ...world,
      heroes: [...world.heroes, ...extraHeroes],
      minions: minions.length === 0 ? world.minions : [...world.minions, ...minions],
      projectiles: projectiles.length === 0 ? world.projectiles : [...world.projectiles, ...projectiles],
      areas: areas.length === 0 ? world.areas : [...world.areas, ...areas],
    };
  };

  const dispatch = (events: readonly WorldEvent[], world: World): void => {
    if (events.length === 0) return;
    effects.handle(events, viewOf(world));
  };

  const ensurePeer = (id: string, pose: OtherFxPose, world: World): RemotePeer => {
    const existing: RemotePeer | undefined = peers.get(id);
    if (existing !== undefined) return existing;
    nextActorId -= 1;
    const actor: PlayerState = makeRemoteHero(nextActorId, pose, world.player);
    const created: RemotePeer = { id, actor, charging: pose.charging, chargeTimer: 0, stepAccum: 0, lastX: pose.x, lastZ: pose.z };
    peers.set(id, created);
    return created;
  };

  const removeProjectileAt = (index: number, hit: boolean, world: World | null): void => {
    const removed: ProjectileState | undefined = projectiles[index];
    if (removed === undefined) return;
    projectiles.splice(index, 1);
    if (world !== null) dispatch([{ type: 'projectile_end', id: removed.id, pos: { ...removed.pos }, hit, skill: removed.skill }], world);
  };

  const removeAreaAt = (index: number, world: World | null): void => {
    const removed: AreaState | undefined = areas[index];
    if (removed === undefined) return;
    areas.splice(index, 1);
    if (world !== null) dispatch([{ type: 'area', area: removed, stage: 'end', hits: 0 }], world);
  };

  const evictProjectiles = (ownerId: number, world: World): void => {
    while (projectiles.filter((item: ProjectileState): boolean => item.ownerId === ownerId).length >= OTHER_FX.maxProjectilesPerPlayer) {
      const index: number = projectiles.findIndex((item: ProjectileState): boolean => item.ownerId === ownerId);
      if (index < 0) break;
      removeProjectileAt(index, false, world);
    }
    while (projectiles.length >= OTHER_FX.maxProjectiles) removeProjectileAt(0, false, world);
  };

  const evictAreas = (ownerId: number, world: World): void => {
    while (areas.filter((item: AreaState): boolean => item.ownerId === ownerId).length >= OTHER_FX.maxAreasPerPlayer) {
      const index: number = areas.findIndex((item: AreaState): boolean => item.ownerId === ownerId);
      if (index < 0) break;
      removeAreaAt(index, world);
    }
    while (areas.length >= OTHER_FX.maxAreas) removeAreaAt(0, world);
  };

  const spawnPortal = (x: number, z: number): void => {
    while (portals.length >= OTHER_FX.maxPortals) {
      const oldest: PortalBurst | undefined = portals.shift();
      oldest?.ring.dispose();
    }
    const ring: GroundLight = createGroundLight(PORTAL_COLOR, { kind: 'round', radius: OTHER_FX.portalRadius, inner: 0, arc: Math.PI * 2 }, { fill: OTHER_FX.portalFill, band: 1, width: OTHER_FX.portalWidth, wobble: OTHER_FX.portalWobble });
    ring.mesh.position.set(x, floorUp(x, GROUND_LIGHT.height + 0.04, z), z);
    ring.front(0);
    ring.pose(OTHER_FX.portalGlow, 0);
    scene.add(ring.mesh);
    portals.push({ ring, age: 0 });
    particles.burst({ x, y: OTHER_FX.portalLift, z, count: OTHER_FX.portalMotes, color: PORTAL_COLOR, dirX: 0, dirZ: 1, spread: Math.PI * 2, ...PORTAL_SPRAY });
  };

  const fadeSummon = (figure: MinionState, world: World): void => {
    if (figure.timeLeft <= 0) return;
    figure.timeLeft = 0;
    dispatch([{ type: 'minion_fade', minionId: figure.id, calledBy: figure.calledBy, pos: figure.pos }], world);
  };

  const spawnSummon = (owner: PlayerState, fx: Extract<HideoutFxPayload, { kind: 'summon' }>, world: World): void => {
    const delivery = content.skills.get(fx.skill)?.delivery;
    if (delivery?.type !== 'summon') return;
    const def = content.minions.get(delivery.minion);
    const attack: SkillDef | undefined = def === undefined ? undefined : content.skills.get(def.attack);
    if (def === undefined || attack === undefined) return;
    const active: MinionState[] = minions.filter((m: MinionState): boolean => m.ownerId === owner.id && m.def === def && m.timeLeft > 0);
    const replaced: MinionState | undefined = active.find((m: MinionState): boolean => m.slot === fx.slot) ?? (active.length >= delivery.limit ? active[0] : undefined);
    if (replaced !== undefined) fadeSummon(replaced, world);
    let slot: number = 0;
    while (active.some((m: MinionState): boolean => m.timeLeft > 0 && m.slot === slot)) slot += 1;
    if (minions.length >= OTHER_FX.maxMinions) {
      const index: number = Math.max(0, minions.findIndex((m: MinionState): boolean => m.timeLeft <= 0));
      const oldest: MinionState | undefined = minions[index];
      if (oldest !== undefined) fadeSummon(oldest, world);
      minions.splice(index, 1);
    }
    const lifetime: number = fx.lifetime ?? delivery.lifetime;
    const pos: Vec2 = { x: fx.x, z: fx.z };
    nextEntityId -= 1;
    minions.push({
      id: nextEntityId, ownerId: owner.id, def, attack, calledBy: fx.skill, slot: fx.slot ?? slot,
      lifetime, timeLeft: lifetime, age: 0, pos, facing: owner.facing, moving: false,
      cooldown: def.rise, strikeLeft: 0, targetId: null, member: fx.slot ?? slot, recalledAt: null,
    });
    dispatch([{ type: 'minion_rise', minionId: nextEntityId, pos }], world);
  };

  const stepSummons = (dt: number, world: World): void => {
    if (minions.length === 0) return;
    const view: World = { ...world, heroes: Array.from(peers.values(), (peer: RemotePeer): PlayerState => peer.actor), minions, minionBrain: null, monsters: [], events: [] };
    stepMinions(view, dt, (): number => 0);
    minions = view.minions;
    dispatch(view.events, world);
  };

  const stepProjectiles = (dt: number, world: World): void => {
    for (let index: number = projectiles.length - 1; index >= 0; index -= 1) {
      const shot: ProjectileState | undefined = projectiles[index];
      if (shot === undefined || shot.skill.delivery.type !== 'projectile') {
        projectiles.splice(index, 1);
        continue;
      }
      let travel: number = Math.min(shot.skill.delivery.speed * dt, shot.distanceLeft);
      let blocked: boolean = false;
      while (travel > 0) {
        const step: number = Math.min(travel, SKILLS.projectileStep);
        const was: Vec2 = { x: shot.pos.x, z: shot.pos.z };
        travel -= step;
        shot.pos.x += shot.direction.x * step;
        shot.pos.z += shot.direction.z * step;
        shot.distanceLeft -= step;
        if (isSolid(world.grid, shot.pos.x, shot.pos.z) || !sameFloor(world, was, shot.pos)) {
          blocked = true;
          break;
        }
      }
      if (blocked || shot.distanceLeft <= 0) removeProjectileAt(index, blocked, world);
    }
  };

  const stepAreas = (dt: number, world: World): void => {
    const byActor: Map<number, PlayerState> = new Map<number, PlayerState>();
    for (const peer of peers.values()) byActor.set(peer.actor.id, peer.actor);
    const pulsed: WorldEvent[] = [];
    for (let index: number = areas.length - 1; index >= 0; index -= 1) {
      const area: AreaState | undefined = areas[index];
      if (area === undefined || area.skill.delivery.type !== 'area') {
        areas.splice(index, 1);
        continue;
      }
      if (area.skill.delivery.anchor === 'caster') {
        const owner: PlayerState | undefined = byActor.get(area.ownerId);
        if (owner === undefined) {
          removeAreaAt(index, world);
          continue;
        }
        area.pos.x = owner.pos.x;
        area.pos.z = owner.pos.z;
      }
      area.timeLeft -= dt;
      const pulse: number = area.skill.delivery.pulse;
      if (pulse > 0 && area.timeLeft > 0) {
        area.pulseLeft -= dt;
        while (area.pulseLeft <= 0 && area.timeLeft > 0) {
          area.pulseLeft += pulse;
          area.pulses += 1;
          pulsed.push({ type: 'area', area, stage: 'pulse', hits: 0 });
        }
      }
      if (area.timeLeft <= 0) removeAreaAt(index, world);
    }
    if (pulsed.length > 0) dispatch(pulsed, world);
  };

  const stepPortals = (dt: number): void => {
    for (let index: number = portals.length - 1; index >= 0; index -= 1) {
      const portal: PortalBurst | undefined = portals[index];
      if (portal === undefined) continue;
      portal.age += dt;
      if (portal.age >= OTHER_FX.portalDuration) {
        portal.ring.dispose();
        portals.splice(index, 1);
        continue;
      }
      const share: number = portal.age / OTHER_FX.portalDuration;
      portal.ring.front(spread(share));
      portal.ring.pose(OTHER_FX.portalGlow * flare(share), portal.age);
    }
  };

  const stepPeerCosmetics = (dt: number, world: World): void => {
    const reduced: boolean = reducedMotion();
    for (const peer of peers.values()) {
      const { actor } = peer;
      const dx: number = actor.pos.x - peer.lastX;
      const dz: number = actor.pos.z - peer.lastZ;
      const moved: number = Math.hypot(dx, dz);
      peer.lastX = actor.pos.x;
      peer.lastZ = actor.pos.z;
      const onFoot: boolean = actor.moving && actor.gait >= OTHER_FX.footMinSpeed && actor.action?.skill.press?.type !== 'travel' && actor.action?.skill.delivery.type !== 'dash';
      if (onFoot && moved > 1e-4 && moved < 4) {
        peer.stepAccum += moved;
        if (peer.stepAccum >= OTHER_FX.stepEvery) {
          peer.stepAccum = 0;
          footfallAt(particles, world, actor.pos, { x: dx / moved, z: dz / moved }, reduced);
        }
      } else if (!actor.moving) {
        peer.stepAccum = 0;
      }
      if (peer.charging === null) {
        peer.chargeTimer = 0;
        continue;
      }
      peer.chargeTimer -= dt;
      if (peer.chargeTimer > 0) continue;
      peer.chargeTimer = OTHER_FX.chargeEvery;
      const charge: number = peer.charging.charge;
      const color: Color = colorOf(peer.charging.skill.vfx.color);
      const ax: number = actor.pos.x + peer.charging.direction.x * 0.3;
      const az: number = actor.pos.z + peer.charging.direction.z * 0.3;
      for (let count: number = 0; count < OTHER_FX.chargeMotes; count += 1) {
        const angle: number = Math.random() * Math.PI * 2;
        const reach: number = OTHER_FX.chargeReach * (1.2 - charge * 0.5);
        particles.burst({
          x: ax + Math.sin(angle) * reach,
          y: OTHER_FX.chargeHeight + (Math.random() - 0.3) * reach * 0.6,
          z: az + Math.cos(angle) * reach,
          count: 1,
          color,
          dirX: -Math.sin(angle),
          dirZ: -Math.cos(angle),
          spread: 0.25,
          speed: { min: reach * 2.5, max: reach * 3.5 },
          lift: { min: -0.4, max: 0.4 },
          life: { min: 0.16, max: 0.24 },
          size: { min: 0.14 + charge * 0.18, max: 0.28 + charge * 0.3 },
          gravity: 0,
          drag: 0,
          jitter: 0,
        });
      }
    }
  };

  return {
    syncPose(id: string, pose: OtherFxPose, world: World): PlayerState {
      const peer: RemotePeer = ensurePeer(id, pose, world);
      peer.actor.hero = heroOf(content, pose.hero ?? null).id;
      peer.actor.pos.x = pose.x;
      peer.actor.pos.z = pose.z;
      peer.actor.facing = pose.facing;
      peer.actor.moving = pose.moving;
      peer.actor.gait = pose.speed;
      peer.actor.action = pose.action;
      peer.actor.motion = pose.action?.skill.delivery.type === 'dash' && pose.action.travelLeft > 0 ? 'dash' : pose.moving ? 'stride' : 'still';
      peer.charging = pose.charging;
      return peer.actor;
    },
    apply(id: string, fx: HideoutFxPayload, world: World): void {
      const peer: RemotePeer | undefined = peers.get(id);
      if (peer === undefined) return;
      const actorId: number = peer.actor.id;
      switch (fx.kind) {
        case 'skill_start': {
          const base: SkillDef | undefined = content.skills.get(fx.skill);
          if (base === undefined) return;
          const skill: SkillDef = fx.anim === undefined ? base : { ...base, animation: fx.anim };
          dispatch([{ type: 'skill_start', actorId, skill, direction: unitDir(fx.dirX, fx.dirZ), windup: fx.windup, recovery: fx.recovery }], world);
          return;
        }
        case 'skill_impact': {
          const base: SkillDef | undefined = content.skills.get(fx.skill);
          if (base === undefined) return;
          const skill: SkillDef = scaleImpactSkill(base, fx.areaScale);
          dispatch([{ type: 'skill_impact', actorId, team: 'player', skill, origin: { x: fx.x, z: fx.z }, direction: unitDir(fx.dirX, fx.dirZ), hits: 0, echo: fx.echo === true }], world);
          return;
        }
        case 'action_end': {
          if (fx.reason === 'interrupt') {
            dispatch([{ type: 'skill_interrupt', actorId }], world);
            return;
          }
          if (fx.reason === 'channel' && fx.skill !== undefined) {
            const skill: SkillDef | undefined = content.skills.get(fx.skill);
            if (skill !== undefined) dispatch([{ type: 'channel_end', actorId, skill }], world);
          }
          return;
        }
        case 'blink': {
          const skill: SkillDef | undefined = content.skills.get(fx.skill);
          if (skill === undefined) return;
          dispatch([{ type: 'blink', actorId, skill, from: { x: fx.fromX, z: fx.fromZ }, to: { x: fx.toX, z: fx.toZ } }], world);
          return;
        }
        case 'beam': {
          const skill: SkillDef | undefined = content.skills.get(fx.skill);
          if (skill === undefined) return;
          dispatch([{ type: 'beam', actorId, team: 'player', skill, from: { x: fx.fromX, z: fx.fromZ }, to: { x: fx.toX, z: fx.toZ }, hits: 0 }], world);
          return;
        }
        case 'chain': {
          const skill: SkillDef | undefined = content.skills.get(fx.skill);
          if (skill === undefined) return;
          dispatch([{ type: 'chain', actorId, team: 'player', skill, points: [{ x: fx.fromX, z: fx.fromZ }, { x: fx.toX, z: fx.toZ }] }], world);
          return;
        }
        case 'projectile': {
          const base: SkillDef | undefined = content.skills.get(fx.skill);
          if (base === undefined || base.delivery.type !== 'projectile') return;
          evictProjectiles(actorId, world);
          nextEntityId -= 1;
          const skill: SkillDef = { ...base, delivery: { ...base.delivery, speed: fx.speed, range: fx.range } };
          const direction: Vec2 = unitDir(fx.dirX, fx.dirZ);
          const projectile: ProjectileState = {
            id: nextEntityId,
            ownerId: actorId,
            from: { x: fx.fromX, z: fx.fromZ },
            team: 'player',
            faction: null,
            skill,
            damageMin: 0,
            damageMax: 0,
            damagePercent: 0,
            critChance: 0,
            critMultiplier: 1,
            pos: { x: fx.fromX, z: fx.fromZ },
            direction,
            distanceLeft: fx.range,
            pierceLeft: 0,
            hitIds: [],
            echo: fx.echo === true,
          };
          projectiles.push(projectile);
          dispatch([{ type: 'projectile_spawn', projectile }], world);
          return;
        }
        case 'area': {
          const base: SkillDef | undefined = content.skills.get(fx.skill);
          const skill: SkillDef | null = base === undefined ? null : scaleAreaSkill(base, fx.radiusScale, fx.duration);
          if (skill === null || skill.delivery.type !== 'area') return;
          evictAreas(actorId, world);
          nextEntityId -= 1;
          const from: Vec2 = { x: peer.actor.pos.x, z: peer.actor.pos.z };
          const area: AreaState = {
            id: nextEntityId,
            ownerId: actorId,
            from,
            pos: { x: fx.x, z: fx.z },
            toward: unitDir(fx.dirX, fx.dirZ),
            reach: fx.reach,
            skill,
            offence: cosmeticOffence(actorId, from),
            timeLeft: fx.duration,
            pulseLeft: skill.delivery.pulse > 0 ? skill.delivery.pulse : 0,
            pulses: 0,
          };
          areas.push(area);
          dispatch([{ type: 'area', area, stage: 'start', hits: 0 }], world);
          return;
        }
        case 'summon': {
          spawnSummon(peer.actor, fx, world);
          return;
        }
        case 'flask':
          dispatch([{ type: 'flask_used', slot: 0, flask: fx.resource, resource: fx.resource, pos: { x: fx.x, z: fx.z } }], world);
          return;
        case 'level_up':
          dispatch([{ type: 'level_up', hero: actorId, level: 1 }], world);
          return;
        case 'portal':
          spawnPortal(fx.x, fx.z);
          return;
      }
    },
    step(dt: number, world: World): void {
      stepSummons(dt, world);
      stepProjectiles(dt, world);
      stepAreas(dt, world);
      stepPortals(dt);
      stepPeerCosmetics(dt, world);
    },
    forget(id: string, world: World | null): void {
      const peer: RemotePeer | undefined = peers.get(id);
      if (peer === undefined) return;
      const ownerId: number = peer.actor.id;
      for (let index: number = projectiles.length - 1; index >= 0; index -= 1) {
        if (projectiles[index]?.ownerId === ownerId) removeProjectileAt(index, false, world);
      }
      for (let index: number = areas.length - 1; index >= 0; index -= 1) {
        if (areas[index]?.ownerId === ownerId) removeAreaAt(index, world);
      }
      if (world !== null) dispatch([{ type: 'skill_interrupt', actorId: ownerId }], world);
      if (world !== null) {
        for (const figure of minions) if (figure.ownerId === ownerId) fadeSummon(figure, world);
      }
      minions = minions.filter((m: MinionState): boolean => m.ownerId !== ownerId);
      peers.delete(id);
    },
    clear(world: World | null): void {
      for (let index: number = projectiles.length - 1; index >= 0; index -= 1) removeProjectileAt(index, false, world);
      for (let index: number = areas.length - 1; index >= 0; index -= 1) removeAreaAt(index, world);
      for (const portal of portals.splice(0, portals.length)) portal.ring.dispose();
      minions = [];
      peers.clear();
    },
    fxWorld: viewOf,
    stats: (): { readonly actors: number; readonly projectiles: number; readonly areas: number; readonly portals: number } => ({
      actors: peers.size,
      projectiles: projectiles.length,
      areas: areas.length,
      portals: portals.length,
    }),
  };
}
