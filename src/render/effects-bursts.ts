import { lightChest } from './chest-light.ts';
import { ownerFinish } from './encounter-finish.ts';
import { Color } from 'three';
import type { FlaskResource } from '../../sim/content/flasks.ts';
import type { SkillDef } from '../../sim/content/types.ts';
import { baseOf } from '../../sim/items.ts';
import type { MonsterState, PlayerState, World, WorldEvent } from '../../sim/world/types.ts';
import type { BurstOptions } from './particles.ts';
import type { Telegraphs } from './telegraphs.ts';

export const EFFECT_BURSTS = {
  levelReach: 4.4,
  levelLight: 14,
  levelLightHeight: 2.4,
  levelShake: 0.12,
  levelMotes: 54,
  levelDust: 26,
  ringTime: 0.42,
  checkpointReach: 4,
  phaseReach: 9,
  phaseShake: 0.5,
  defeatReaches: [12, 7],
  defeatShake: 0.9,
  defeatSparks: 90,
  markRise: 0.4,
  returnHeight: 0.1,
  returnMotes: 34,
  returnLight: 12,
  returnLightHeight: 2.1,
  guardSparks: 14,
  breakSparks: 30,
  guardShake: 0.12,
  breakShake: 0.35,
  breakRing: 2.4,
  guardHeight: 1.3,
  guardBack: 0.5,
  echoRingTime: 0.48,
  echoMinRadius: 1.4,
  echoArcScale: 0.75,
  echoSparks: 16,
  echoHeight: 1.15,
  echoLight: 5,
  echoRingGlow: 0.1,
  reviveRing: 2.2,
  reviveRingTime: 0.65,
  reviveSparks: 28,
  reviveHeight: 0.6,
  reviveLight: 32,
  reviveThreadSteps: 6,
  reviveThreadHeight: 1.05,
  reviveThreadSparks: 2,
  armedFront: 2.8,
  armedHeight: 1.1,
  armedSparks: 40,
  armedLight: 8,
  armedLightHeight: 1.9,
  armedShake: 0.14,
  fieldEndRingTime: 0.72,
  fieldEndHeight: 0.35,
  fieldEndSparks: 14,
  fieldEndJitterScale: 0.55,
} as const;

const GOLD: Color = new Color(0xffc94d);
const LEVEL_WAVE: Color = new Color(0xffd39a).multiplyScalar(0.6);
const LEVEL_DUST: Color = new Color(0x39332a);
const EMBER: Color = new Color(0xff8a2e);
const TELEGRAPH: Color = new Color(0xc65a4a);
const SPARK: Color = new Color(0xffc070);
const ECHO_GLOW: Color = new Color(0xe6d4a3);
const ECHO_BRASS: Color = new Color(0xcf8538);
const ECHO_SWEEP: Partial<BurstOptions> = { speed: { min: 1.6, max: 4.2 }, lift: { min: 0.1, max: 1.2 }, life: { min: 0.13, max: 0.29 }, size: { min: 0.08, max: 0.17 }, gravity: 5, drag: 3.8, spread: 0.95, jitter: 0.21 };
const ECHO_SPRAY: Partial<BurstOptions> = { speed: { min: 1.2, max: 4.5 }, lift: { min: 0.8, max: 3.4 }, life: { min: 0.24, max: 0.52 }, size: { min: 0.18, max: 0.42 }, gravity: 0.6, drag: 2.1, spread: 1.4, jitter: 0.35 };
const REVIVE_SPRAY: Partial<BurstOptions> = { speed: { min: 0.4, max: 2.1 }, lift: { min: 1.8, max: 5.4 }, life: { min: 0.45, max: 0.95 }, size: { min: 0.18, max: 0.44 }, gravity: -0.6, drag: 1.4, jitter: 0.55 };
const REVIVE_THREAD_SPRAY: Partial<BurstOptions> = { speed: { min: 0.1, max: 0.6 }, lift: { min: 0.4, max: 1.4 }, life: { min: 0.3, max: 0.6 }, size: { min: 0.14, max: 0.28 }, gravity: -0.4, drag: 1.8, jitter: 0.14 };
const FIELD_END_SPRAY: Partial<BurstOptions> = { speed: { min: 0.15, max: 0.85 }, lift: { min: 0.5, max: 1.8 }, life: { min: 0.45, max: 0.85 }, size: { min: 0.18, max: 0.4 }, gravity: -0.35, drag: 1.6 };
const LEVEL_MOTES: Partial<BurstOptions> = { speed: { min: 0.1, max: 0.9 }, lift: { min: 1.6, max: 7.5 }, life: { min: 0.7, max: 1.7 }, size: { min: 0.06, max: 0.18 }, gravity: -0.6, drag: 0.9, jitter: 0.95 };
const LEVEL_BLAST: Partial<BurstOptions> = { speed: { min: 3.2, max: 6.4 }, lift: { min: 0.1, max: 0.8 }, life: { min: 0.45, max: 0.95 }, size: { min: 0.4, max: 0.95 }, gravity: 0, drag: 3.1, jitter: 0.5 };
const RETURN_MOTES: Partial<BurstOptions> = { speed: { min: 0.1, max: 0.7 }, lift: { min: 0.7, max: 2.6 }, life: { min: 1, max: 2.3 }, size: { min: 0.05, max: 0.15 }, gravity: -0.5, drag: 0.8, jitter: 0.9 };
const FLASK_GLOW: Readonly<Record<FlaskResource, Color>> = { life: new Color(0xd8402e), mana: new Color(0x4f9be0) };
const FLASK_SPRAY: Partial<BurstOptions> = { speed: { min: 0.3, max: 1.4 }, lift: { min: 1.5, max: 4 }, life: { min: 0.5, max: 1 }, size: { min: 0.15, max: 0.35 }, gravity: 1, drag: 1.4, jitter: 0.6 };
const ARMED_GLOW: Color = new Color(0xcfe2ff);
const ARMED_SPRAY: Partial<BurstOptions> = { speed: { min: 0.8, max: 4.2 }, lift: { min: 1.6, max: 6.4 }, life: { min: 0.4, max: 0.95 }, size: { min: 0.18, max: 0.42 }, gravity: 3.2, drag: 1.5, jitter: 0.5 };
export const FLASK_BURST = { height: 0.5, count: 22, drawTime: 0.46 } as const;

export interface EffectBurstKit {
  readonly gather: (x: number, z: number, color: Color, duration: number) => void;
  readonly front: (x: number, z: number, radius: number, color: Color) => void;
  readonly ring: (x: number, z: number, radius: number, color: Color, duration: number) => void;
  readonly spray: (x: number, y: number, z: number, color: Color, count: number, overrides: Partial<BurstOptions>) => void;
  readonly burst: (x: number, z: number, radius: number, skill: SkillDef) => void;
  readonly flashLight: (x: number, y: number, z: number, color: Color, intensity: number) => void;
  readonly colorOf: (hex: string) => Color;
  readonly cancelOwned: (owner: number) => void;
  readonly trauma: (amount: number) => void;
  readonly markMomentous: () => void;
  readonly telegraphs: Telegraphs;
}

export function handleHazardBurst(kit: EffectBurstKit, event: Extract<WorldEvent, { type: 'hazard' }>, world?: World): void {
  const hazard = event.hazard;
  const field = event.burst && hazard.skill.delivery.type === 'field' ? kit.telegraphs.fieldLook(hazard.id) : undefined;
  const finish = field === undefined && hazard.skill.delivery.type === 'field' ? ownerFinish(world, hazard.ownerId, 'field') : undefined;
  const fieldRadius: number = field?.radius ?? (hazard.radius + (finish === undefined ? 0 : world?.player.radius ?? 0));
  const color: Color = field?.color ?? kit.colorOf(finish?.slow ?? hazard.skill.vfx.color);
  if (!event.burst) {
    if (hazard.skill.delivery.type === 'field') kit.telegraphs.field(hazard.id, hazard.pos, fieldRadius, color, finish !== undefined);
    else kit.telegraphs.start(hazard.id, 'hazard', hazard.pos, { x: 0, z: 1 }, hazard.skill, hazard.delay, TELEGRAPH, 0);
    kit.spray(hazard.pos.x, 0.2, hazard.pos.z, color, 10, { speed: { min: 0.2, max: 1 }, lift: { min: 0.5, max: 2 }, life: { min: EFFECT_BURSTS.markRise, max: hazard.delay }, gravity: -0.5, jitter: hazard.radius * 0.5 });
    return;
  }
  kit.cancelOwned(hazard.id);
  if (hazard.skill.delivery.type === 'field') {
    kit.ring(hazard.pos.x, hazard.pos.z, fieldRadius, color, EFFECT_BURSTS.fieldEndRingTime);
    kit.spray(hazard.pos.x, EFFECT_BURSTS.fieldEndHeight, hazard.pos.z, color, EFFECT_BURSTS.fieldEndSparks, { ...FIELD_END_SPRAY, jitter: hazard.radius * EFFECT_BURSTS.fieldEndJitterScale });
    return;
  }
  kit.burst(hazard.pos.x, hazard.pos.z, hazard.radius, hazard.skill);
  if (event.hits > 0) kit.trauma(hazard.skill.shake);
}

export function handleEchoBurst(kit: EffectBurstKit, event: Extract<WorldEvent, { type: 'skill_impact' }>): void {
  const delivery = event.skill.delivery;
  if (delivery.type === 'projectile') return;
  const radius: number = delivery.type === 'nova' ? delivery.radius : delivery.type === 'arc' ? delivery.reach * EFFECT_BURSTS.echoArcScale : EFFECT_BURSTS.echoMinRadius;
  const sweep: boolean = event.team === 'monster' && delivery.type === 'arc';
  const color: Color = sweep ? ECHO_BRASS : ECHO_GLOW;
  kit.ring(event.origin.x, event.origin.z, radius, color.clone().multiplyScalar(EFFECT_BURSTS.echoRingGlow), EFFECT_BURSTS.echoRingTime);
  kit.spray(event.origin.x, EFFECT_BURSTS.echoHeight, event.origin.z, color, EFFECT_BURSTS.echoSparks, { ...(sweep ? ECHO_SWEEP : ECHO_SPRAY), dirX: event.direction.x, dirZ: event.direction.z });
  kit.flashLight(event.origin.x, EFFECT_BURSTS.echoHeight, event.origin.z, color, EFFECT_BURSTS.echoLight);
}

export function handleReviveBurst(kit: EffectBurstKit, event: Extract<WorldEvent, { type: 'revive' }>, world: World): void {
  const raised: MonsterState | undefined = world.monsters.find((candidate: MonsterState): boolean => candidate.id === event.monsterId);
  if (raised === undefined) return;
  const caster: MonsterState | undefined = world.monsters.find((candidate: MonsterState): boolean => candidate.id === event.by);
  const color: Color = kit.colorOf(caster?.def.color ?? raised.def.color);
  kit.ring(raised.pos.x, raised.pos.z, EFFECT_BURSTS.reviveRing, color, EFFECT_BURSTS.reviveRingTime);
  kit.spray(raised.pos.x, EFFECT_BURSTS.reviveHeight, raised.pos.z, color, EFFECT_BURSTS.reviveSparks, REVIVE_SPRAY);
  kit.flashLight(raised.pos.x, EFFECT_BURSTS.reviveHeight, raised.pos.z, color, EFFECT_BURSTS.reviveLight);
  if (caster === undefined) return;
  for (let step: number = 1; step <= EFFECT_BURSTS.reviveThreadSteps; step += 1) {
    const share: number = step / (EFFECT_BURSTS.reviveThreadSteps + 1);
    const x: number = caster.pos.x + (raised.pos.x - caster.pos.x) * share;
    const z: number = caster.pos.z + (raised.pos.z - caster.pos.z) * share;
    kit.spray(x, EFFECT_BURSTS.reviveThreadHeight, z, color, EFFECT_BURSTS.reviveThreadSparks, REVIVE_THREAD_SPRAY);
  }
}

export function handleGuardedBurst(kit: EffectBurstKit, event: Extract<WorldEvent, { type: 'guarded' }>): void {
  const lift: number = EFFECT_BURSTS.guardHeight;
  const backX: number = event.pos.x - event.direction.x * EFFECT_BURSTS.guardBack;
  const backZ: number = event.pos.z - event.direction.z * EFFECT_BURSTS.guardBack;
  kit.spray(backX, lift, backZ, SPARK, event.broken ? EFFECT_BURSTS.breakSparks : EFFECT_BURSTS.guardSparks, { dirX: -event.direction.x, dirZ: -event.direction.z, spread: 1.2, speed: { min: 3, max: 10 }, lift: { min: 0.5, max: 5 }, life: { min: 0.12, max: 0.35 }, size: { min: 0.15, max: 0.35 }, gravity: 6 });
  kit.flashLight(backX, lift, backZ, SPARK, event.broken ? 60 : 25);
  kit.trauma(event.broken ? EFFECT_BURSTS.breakShake : EFFECT_BURSTS.guardShake);
  if (event.broken) kit.ring(event.pos.x, event.pos.z, EFFECT_BURSTS.breakRing, SPARK, EFFECT_BURSTS.ringTime);
}

export type WorldBurstEvent = Extract<
  WorldEvent,
  {
    readonly type:
      | 'level_up'
      | 'monster_spawn'
      | 'pickup'
      | 'player_respawn'
      | 'checkpoint'
      | 'boss_defeated'
      | 'boss_phase'
      | 'chest_opened'
      | 'cache_opened'
      | 'flask_used';
  }
>;

export function handleWorldBurst(kit: EffectBurstKit, event: WorldBurstEvent, world: World): void {
  switch (event.type) {
    case 'level_up': {
      const hero: PlayerState | undefined = world.heroes.find((candidate: PlayerState): boolean => candidate.id === event.hero);
      if (hero !== undefined) {
        kit.front(hero.pos.x, hero.pos.z, EFFECT_BURSTS.levelReach, LEVEL_WAVE);
        kit.flashLight(hero.pos.x, EFFECT_BURSTS.levelLightHeight, hero.pos.z, LEVEL_WAVE, EFFECT_BURSTS.levelLight);
        if (hero.id === world.player.id) kit.trauma(EFFECT_BURSTS.levelShake);
        kit.spray(hero.pos.x, 0.12, hero.pos.z, LEVEL_DUST, EFFECT_BURSTS.levelDust, LEVEL_BLAST);
        kit.spray(hero.pos.x, 0.3, hero.pos.z, GOLD, EFFECT_BURSTS.levelMotes, LEVEL_MOTES);
      }
      return;
    }
    case 'monster_spawn': {
      const monster: MonsterState | undefined = world.monsters.find((candidate: MonsterState): boolean => candidate.id === event.monsterId);
      if (monster !== undefined) kit.spray(monster.pos.x, 0.2, monster.pos.z, kit.colorOf(monster.def.color), 16, { speed: { min: 0.5, max: 2.5 }, lift: { min: 2, max: 8 }, life: { min: 0.4, max: 1 }, gravity: 2, jitter: 0.8 });
      return;
    }
    case 'pickup': {
      const { find, content: found } = event.ground;
      const weapon: boolean = find !== null && found.kind === 'item' && (baseOf(world.content, found.item)?.weaponKind ?? null) !== null;
      const armed: PlayerState | undefined = !weapon ? undefined : world.heroes.find((candidate: PlayerState): boolean => candidate.id === event.hero);
      if (armed !== undefined) {
        kit.front(armed.pos.x, armed.pos.z, EFFECT_BURSTS.armedFront, ARMED_GLOW);
        kit.flashLight(armed.pos.x, EFFECT_BURSTS.armedLightHeight, armed.pos.z, ARMED_GLOW, EFFECT_BURSTS.armedLight);
        kit.spray(armed.pos.x, EFFECT_BURSTS.armedHeight, armed.pos.z, ARMED_GLOW, EFFECT_BURSTS.armedSparks, ARMED_SPRAY);
        kit.trauma(EFFECT_BURSTS.armedShake);
        return;
      }
      kit.spray(event.ground.pos.x, 0.5, event.ground.pos.z, GOLD, event.ground.content.kind === 'gold' ? 12 : 20, { speed: { min: 0.5, max: 3 }, lift: { min: 2, max: 7 }, life: { min: 0.3, max: 0.7 }, gravity: 4 });
      return;
    }
    case 'player_respawn': {
      const risen: PlayerState | undefined = world.heroes.find((candidate: PlayerState): boolean => candidate.id === event.hero);
      if (risen === undefined) return;
      kit.spray(risen.pos.x, EFFECT_BURSTS.returnHeight, risen.pos.z, EMBER, EFFECT_BURSTS.returnMotes, RETURN_MOTES);
      kit.flashLight(risen.pos.x, EFFECT_BURSTS.returnLightHeight, risen.pos.z, EMBER, EFFECT_BURSTS.returnLight);
      return;
    }
    case 'checkpoint':
      kit.front(event.pos.x, event.pos.z, EFFECT_BURSTS.checkpointReach, EMBER);
      kit.spray(event.pos.x, 0.3, event.pos.z, EMBER, 26, { speed: { min: 0.5, max: 2.6 }, lift: { min: 2, max: 7 }, life: { min: 0.5, max: 1.1 }, gravity: 2, jitter: 0.6 });
      return;
    case 'boss_defeated': {
      const boss: MonsterState | undefined = world.monsters.find((candidate: MonsterState): boolean => candidate.id === event.monsterId);
      if (boss !== undefined) {
        for (const reach of EFFECT_BURSTS.defeatReaches) kit.front(boss.pos.x, boss.pos.z, reach, kit.colorOf(boss.def.color));
        kit.spray(boss.pos.x, 1.4, boss.pos.z, kit.colorOf(boss.def.color), EFFECT_BURSTS.defeatSparks, { speed: { min: 2, max: 11 }, lift: { min: 2, max: 10 }, life: { min: 0.6, max: 1.6 }, gravity: 2.5, jitter: 0.9 });
        kit.trauma(EFFECT_BURSTS.defeatShake);
        kit.markMomentous();
      }
      return;
    }
    case 'boss_phase': {
      const boss: MonsterState | undefined = world.monsters.find((candidate: MonsterState): boolean => candidate.id === event.monsterId);
      if (boss !== undefined) {
        kit.front(boss.pos.x, boss.pos.z, EFFECT_BURSTS.phaseReach, kit.colorOf(boss.def.color));
        kit.spray(boss.pos.x, 1.4, boss.pos.z, kit.colorOf(boss.def.color), 40, { speed: { min: 2, max: 9 }, lift: { min: 1, max: 8 }, life: { min: 0.4, max: 1.1 }, gravity: 3, jitter: 0.8 });
        kit.trauma(EFFECT_BURSTS.phaseShake);
      }
      return;
    }
    case 'chest_opened':
    case 'cache_opened':
      lightChest(kit, event.pos);
      return;
    case 'flask_used':
      kit.spray(event.pos.x, FLASK_BURST.height, event.pos.z, FLASK_GLOW[event.resource], FLASK_BURST.count, FLASK_SPRAY);
      kit.gather(event.pos.x, event.pos.z, FLASK_GLOW[event.resource], FLASK_BURST.drawTime);
      return;
  }
}
