import { spinContact } from './spin-fire.ts';
import { wheelClap, wheelPulse } from './wheel-pulse.ts';
import { createSpellTrails, type SpellTrails } from './spell-trails.ts';
import type { LevelLight } from './level-light.ts';
import { createLevelLight, lightHero } from './level-light.ts';
import { createHeroWake, type HeroWake } from './hero-wake.ts';
import type { Color, Mesh, Object3D, Scene } from 'three';
import type { SkillVfx, VfxGather } from '../../sim/content/vfx-types.ts';
import type { Vec2 } from '../../sim/math.ts';
import { findActor } from '../../sim/world/combat.ts';
import { SKILLS } from '../../sim/world/skills.ts';
import type { MonsterState, PlayerState, World, WorldEvent } from '../../sim/world/types.ts';
import { programKeepers } from './effect-shapes.ts';
import { isSolid, shotBodyKeepers } from './shot-bodies.ts';
import { surfWave } from './surf.ts';
import type { BladeImpact } from './blade-impact.ts';
import type { HitSparks } from './effects-hits.ts';
import { createHitSparks } from './effects-hits.ts';
import type { MomentWeight } from './time-moment.ts';
import type { CombatFeel } from './effects-feel.ts';
import { createCombatFeel } from './effects-feel.ts';
import type { MonsterWindup } from './effects-monster-windup.ts';
import { createClockCasts, type CastPalm, type ClockCasts } from './clock-cast.ts';
import { createMonsterWindup } from './effects-monster-windup.ts';
import { BONE, createColorCache, DUST, EMBER, TELEGRAPH, WHITE } from './effects-palette.ts';
import type { AddTransient, Transients } from './effects-transients.ts';
import { createTransients } from './effects-transients.ts';
import type { KeeperWarmup } from './effects-warmup.ts';
import { createKeeperWarmup } from './effects-warmup.ts';
import type { Strokes } from './effects-strokes.ts';
import { createStrokes } from './effects-strokes.ts';
import { minionBurst } from './minion-bursts.ts';
import { createMendPulses, type MendPulses } from './mend-pulse.ts';
import type { Shockwave } from './shockwave.ts';
import { charged, createShockwave, landingSparks } from './shockwave.ts';
import type { Telegraphs } from './telegraphs.ts';
import { createTelegraphs } from './telegraphs.ts';
import { hurtKick } from './volley-kick.ts';
import type { DashTrails } from './dash-trail.ts';
import { createDashTrails, dashTrailKeeper } from './dash-trail.ts';
import type { IsoCamera } from './iso-camera.ts';
import type { StormEffects } from './storm-effects.ts';
import { createStormEffects } from './storm-effects.ts';
import { girthOf, matterOf } from './struck-matter.ts';
import type { ParticleSystem } from './particles.ts';
import { renderBudget } from '../mobile/quality.ts';
import type { AbilityCues } from './ability-cues.ts';
import { createAbilityCues } from './ability-cues.ts';
import type { GatherOrbs } from './gather-orb.ts';
import { createGatherOrbs, gatherOrbKeepers } from './gather-orb.ts';
import { lightPoolKeeper } from './light-pool.ts';
import type { MemoryStrikeDeps } from './memory-strike.ts';
import { ROAD_STRIKE, strikeMemory } from './memory-strike.ts';
import type { FireSet } from './fire-set.ts';
import { createFireSet } from './fire-set.ts';
import { fireCurtainKeeper } from './fire-curtain.ts';
import { fireEmberKeeper } from './fire-embers.ts';
import { flameTongueKeeper } from './flame-tongues.ts';
import { auraRibbonKeeper } from './aura-ribbons.ts';
import { firebirdMesh } from './firebird.ts';
import { phoenixKeeper } from './phoenix.ts';
import { clearSkillLights, SKILL_LIGHTS, syncSkillLights } from './skill-lights.ts';
import { createGhostWaves, type GhostWaves } from './ghost-wave.ts';
import type { HurtWash } from './hurt-wash.ts';
import { CALM_WASH, stepWash, washHit } from './hurt-wash.ts';
import type { EffectKit, KitBudget, MotionWatch } from './effect-kit.ts';
import { createEffectKit, heft, KIT, kitBudget, watchMotion } from './effect-kit.ts';
import type { FlashLights } from './flash-lights.ts';
import { createFlashLights } from './flash-lights.ts';
import type { WornPiece } from './worn-light.ts';
import { lightWorn } from './worn-light.ts';
import type { ProjectileViews, ShotTint } from './projectile-views.ts';
import { createProjectileViews, PROJECTILE_VIEWS } from './projectile-views.ts';
import type { FlameSite, TorchFlames } from './torch-flames.ts';
import { createTorchFlames } from './torch-flames.ts';
import type { NovaBurst } from './nova-burst.ts';
import { createNovaBurst } from './nova-burst.ts';
import { bladeTrailKeeper } from './blade-trail.ts';
import { bladePressure } from './blade-pressure.ts';
import type { TailwindGlow } from './tailwind-glow.ts';
import { createTailwindGlow } from './tailwind-glow.ts';
import type { HitBurst } from './hit-burst.ts';
import { createHitBurst, hitBurstKeeper } from './hit-burst.ts';
import { createSpellDebris, type SpellDebris } from './spell-debris.ts';
import { groundStainKeeper } from './ground-stains.ts';
import { weaponGleamKeeper } from './weapon-gleam.ts';
import { sparking, sprayInto } from './spark-spray.ts';
import type { Spray } from './spark-spray.ts';
import type { DeathBursts } from './death-bursts.ts';
import { createDeathBursts } from './death-bursts.ts';
import type { FlightFx } from './flight-fx.ts';
import { createFlightFx } from './flight-fx.ts';
import type { MonsterFx } from './monster-fx.ts';
import { createMonsterFx } from './monster-fx.ts';
import type { FightLight } from './fight-light.ts';
import { createFightLight, FIGHT_GLOWS } from './fight-light.ts';
import type { GuardShimmers } from './guard-shimmer.ts';
import { createGuardShimmers, GUARD_SHIMMERS } from './guard-shimmer.ts';
import type { ReviveTethers } from './revive-tether.ts';
import { createReviveTethers } from './revive-tether.ts';
import { heroFootfall } from './hero-footfall.ts';
import { wetFloor } from './heavy-tread.ts';
import type { LootTouch } from './loot-landing.ts';
import { showTouch } from './loot-landing.ts';
import { handleEchoBurst, handleGuardedBurst, handleHazardBurst, handleReviveBurst, handleWorldBurst } from './effects-bursts.ts';
import type { EffectBurstKit } from './effects-bursts.ts';
export const EFFECTS = {
  ringTime: 0.42,
  boltLight: 14,
  bladeLight: 9,
  bladeContactShare: 0.36,
  bladeAhead: 0.5,
  bladeHeight: 1.1,
  boltLightReach: 1.6,
  flashLights: 3,
  releaseSparks: 5,
  castLift: 1.7,
  castReach: 0.6,
} as const;

export interface Effects {
  handle(events: readonly WorldEvent[], world: World): void;
  update(dt: number, world: World): void;
  clickMarker(x: number, z: number, hostile: boolean): void;
  strikeRoad(x: number, z: number): void;
  lootTouched(touches: readonly LootTouch[]): void;
  takeMoment(): MomentWeight | null;
  setTorches(points: readonly FlameSite[]): void;
  clear(): void;
  showWorn(pieces: readonly WornPiece[], world: World): Color | null;
  showKeepers(): () => void;
  readonly hurt: number;
}

const launchPoint = (from: { readonly x: number; readonly z: number }, direction: { readonly x: number; readonly z: number }): Vec2 => ({ x: from.x + direction.x * SKILLS.projectileOrigin, z: from.z + direction.z * SKILLS.projectileOrigin });

function warmEffects(scene: Scene, levelLight: LevelLight): KeeperWarmup {
  const keepers: Mesh[] = [...programKeepers(WHITE), bladeTrailKeeper(WHITE), bladeTrailKeeper(WHITE, true), hitBurstKeeper(), dashTrailKeeper(WHITE), ...gatherOrbKeepers(WHITE), lightPoolKeeper(WHITE), firebirdMesh(), ...shotBodyKeepers(WHITE), phoenixKeeper(), auraRibbonKeeper(WHITE), fireCurtainKeeper(WHITE), flameTongueKeeper(), fireEmberKeeper(), levelLight.keeper];
  const warmup: KeeperWarmup = createKeeperWarmup(scene, keepers);
  warmup.join([weaponGleamKeeper(), groundStainKeeper()]);
  return warmup;
}

export function createEffects(scene: Scene, particles: ParticleSystem, camera: IsoCamera, onFlash: (power: number) => void, streakSoft: () => boolean, bladeDrew: (actorId: number) => boolean = (): boolean => false, detail: () => number = (): number => 1, castPalm: CastPalm = (): null => null, bladeTip: CastPalm = (): null => null, bladeImpact: BladeImpact | null = null): Effects {
  const transients: Transients = createTransients(scene);
  const feel: CombatFeel = createCombatFeel(camera);
  let wash: HurtWash = CALM_WASH;
  const wake: HeroWake = createHeroWake(scene);
  const levelLight: LevelLight = createLevelLight(scene);

  const flashes: FlashLights = createFlashLights(scene, Math.min(EFFECTS.flashLights, renderBudget().flashLights));
  const warmup: KeeperWarmup = warmEffects(scene, levelLight);
  const colorOf: (hex: string) => Color = createColorCache();

  const foamOf = (vfx: SkillVfx): Color | null => (vfx.water === null ? null : colorOf(vfx.water.foam));

  const add: AddTransient = transients.add;

  const telegraphs: Telegraphs = createTelegraphs(scene, TELEGRAPH, (): boolean => motion.reduced);

  const cancelOwned = (owner: number): void => {
    transients.cancel(owner);
    telegraphs.cancel(owner);
  };

  const riseLight = (x: number, y: number, z: number, color: Color, intensity: number, rise: number): void => flashes.flash(x, y, z, color, intensity, rise);
  const flashLight = (x: number, y: number, z: number, color: Color, intensity: number): void => flashes.flash(x, y, z, color, intensity, KIT.flashRise);

  const motion: MotionWatch = watchMotion();
  const trails: SpellTrails = createSpellTrails(scene);
  const sparkScale = (): number => kitBudget(renderBudget().name, motion.reduced).sparkScale;
  const hitBurst: HitBurst = createHitBurst(scene);
  const debris: SpellDebris = createSpellDebris(hitBurst.scatter);
  const dashTrails: DashTrails = createDashTrails(scene, particles, hitBurst.scatter);
  const kit: EffectKit = createEffectKit(scene, sparking(particles, hitBurst.scatter, detail), riseLight, (): KitBudget => kitBudget(renderBudget().name, motion.reduced));

  const spray: Spray = sprayInto(particles);
  const thrown = (): number => sparkScale() * detail();
  const sparkle: Spray = sprayInto(sparking(particles, hitBurst.scatter, thrown));

  const strokes: Strokes = createStrokes(add);
  const { slash, front, gather, rake, ring, mark } = strokes;
  const surf = (x: number, z: number, radius: number, foam: Color, water: Color, duration: number): void => surfWave(add, x, z, radius, foam, water, duration);

  const cues: AbilityCues = createAbilityCues({ add, spray, sparks: sparkle, flashLight, gather: riseLight, ring, scatter: hitBurst.scatter, density: thrown });
  const orbs: GatherOrbs = createGatherOrbs({ add, spray, sparks: sparkle, gather: riseLight, flashLight });
  const waves: GhostWaves = createGhostWaves({ parent: scene, spray });
  const fires: FireSet = createFireSet({ parent: scene, kit, spray, sparks: sparkle, flashLight, colorOf, trauma: (amount: number): void => camera.addTrauma(amount), density: thrown });
  const flightFx: FlightFx = createFlightFx({ spray: sparkle, ring, flashLight, colorOf, parent: scene });
  const monsterFx: MonsterFx = createMonsterFx({ spray: sparkle, ring, flashLight, colorOf });
  const mends: MendPulses = createMendPulses({ add, spray, flashLight });
  const tethers: ReviveTethers = createReviveTethers(scene, colorOf);
  const shimmers: GuardShimmers = createGuardShimmers({ parent: scene, spray: sparkle, colorOf, most: (): number => GUARD_SHIMMERS[renderBudget().name] });
  const fightLight: FightLight = createFightLight({ parent: scene, flash: flashLight, spray: sparkle, shade: (x: number, z: number, radius: number): void => cues.shade(x, z, radius), colorOf, glows: (): number => FIGHT_GLOWS[renderBudget().name] });
  const sparks = landingSparks(bladeTip, sparkle);
  const shockwave: Shockwave = createShockwave({ contact: sparks.contact, add, spray: sparkle, flashLight, shade: (x: number, z: number, radius: number): void => cues.shade(x, z, radius), char: (x: number, z: number, radius: number): void => hits.char(x, z, radius), kit, dust: DUST, scatter: hitBurst.scatter, density: thrown });
  const burst: NovaBurst = createNovaBurst({ spray, surf, ring, ringTime: EFFECTS.ringTime, cues, mends, shockwave, colorOf });
  const burstKit: EffectBurstKit = {
    front, gather, ring,
    spray: sparkle,
    burst, flashLight, colorOf, cancelOwned,
    trauma: (amount: number): void => camera.addTrauma(amount),
    markMomentous: (): void => feel.mark(),
    telegraphs,
  };

  const streakGlow: TailwindGlow = createTailwindGlow({ scene, ring, mark, spray: sparkle, flashLight, colorOf, trauma: (amount: number): void => camera.addTrauma(amount), soft: streakSoft });

  const hits: HitSparks = createHitSparks({ kit, bladeImpact, spray, flashes, reduced: (): boolean => motion.reduced, parent: scene, burst: hitBurst, density: sparkScale });
  const strikeDeps: MemoryStrikeDeps = { kit, char: (x: number, z: number, radius: number): void => hits.char(x, z, radius) };

  const clock: ClockCasts = createClockCasts(scene, castPalm, (): boolean => motion.reduced);
  const monsterWindup: MonsterWindup = createMonsterWindup({ fightLight, tethers, telegraphs, spray: sparkle, colorOf, clock });

  const onSkillStart = (event: Extract<WorldEvent, { type: 'skill_start' }>, world: World): void => {
    const gathered: VfxGather | null = event.skill.vfx.gather;
    if (gathered !== null) {
      const caster = findActor(world, event.actorId);
      if (caster !== null) orbs.start(event.actorId, launchPoint(caster.pos, event.direction), PROJECTILE_VIEWS.height, gathered, event.windup, colorOf(event.skill.vfx.color));
    }
    if (event.skill.vfx.style === 'roll') {
      const roller = findActor(world, event.actorId);
      if (roller !== null) dashTrails.start(event.actorId, roller.pos, event.direction, colorOf(event.skill.vfx.shadow?.color ?? event.skill.vfx.color), colorOf(event.skill.vfx.color), foamOf(event.skill.vfx), wetFloor(world));
    }
    const hero: PlayerState | undefined = world.heroes.find((candidate: PlayerState): boolean => candidate.id === event.actorId);
    if (event.skill.press?.type === 'travel' && hero !== undefined) {
      flightFx.takeoff(event.actorId, hero.pos, colorOf(event.skill.vfx.color), event.skill.vfx.light);
    }
    if (hero !== undefined) {
      if (event.skill.press?.type !== 'charge') cues.windup(event.actorId, hero.pos, event.direction, event.skill, event.windup, colorOf(event.skill.vfx.color));
      return;
    }
    const monster: MonsterState | undefined = world.monsters.find((candidate: MonsterState): boolean => candidate.id === event.actorId);
    if (monster === undefined) return;
    monsterWindup(event, monster, world);
  };
  const onImpact = (event: Extract<WorldEvent, { type: 'skill_impact' }>, world: World, events: readonly WorldEvent[]): void => {
    const color: Color = colorOf(event.skill.vfx.color);
    const delivery = event.skill.delivery;
    const wheel: boolean = wheelClap(event.echo, event.skill, event.fromPulse);
    if (!event.echo) cancelOwned(event.actorId);
    if (event.echo && !wheel) handleEchoBurst(burstKit, event);
    const palm = clock.release(event);
    if (!motion.reduced && palm === null) trails.take(event, world);
    fightLight.release(event, world, palm);
    const splashed: boolean = hits.slam(event, world, color);
    if (event.skill.vfx.gather !== null) orbs.release(launchPoint(event.origin, event.direction), PROJECTILE_VIEWS.height, event.direction, event.skill.vfx.gather, color);
    switch (delivery.type) {
      case 'arc': {
        const weight: number = heft(event.skill.shake);
        const lit: Color = event.skill.vfx.lightning === null ? color : charged(color);
        if (event.echo || !bladeDrew(event.actorId)) slash(event.origin.x, event.origin.z, event.direction, delivery.reach * hits.heftReach(weight), delivery.arcDegrees, lit, event.team === 'monster', event.team === 'player' && event.skill.damage.type === 'physical' && event.skill.vfx.lightning === null);
        else {
          const energy: number = EFFECTS.bladeLight * (1 + weight) * (event.hits > 0 ? EFFECTS.bladeContactShare : 1);
          flashLight(event.origin.x + event.direction.x * delivery.reach * EFFECTS.bladeAhead, EFFECTS.bladeHeight, event.origin.z + event.direction.z * delivery.reach * EFFECTS.bladeAhead, color, energy);
          if (!motion.reduced) bladePressure(add, event, events, lit);
        }
        if (weight <= 0) break;
        hits.thump(event.origin, event.direction, delivery.reach, weight, lit);
        break;
      }
      case 'nova':
        if (wheel) wheelPulse(add, burstKit, event.origin, delivery.radius, Math.atan2(event.direction.x, event.direction.z), motion.reduced);
        else burst(event.origin.x, event.origin.z, delivery.radius, event.skill, splashed ? event.actorId : undefined);
        if (event.skill.vfx.style === 'claw') rake(event.origin.x, event.origin.z, event.direction, delivery.radius, color);
        break;
      case 'mark':
      case 'field':
        spray(event.origin.x + event.direction.x * EFFECTS.castReach, EFFECTS.castLift, event.origin.z + event.direction.z * EFFECTS.castReach, color, 12, { speed: { min: 1, max: 4 }, lift: { min: 0.5, max: 3 }, life: { min: 0.2, max: 0.5 } });
        break;
      case 'projectile':
        if (event.skill.vfx.lightning === null && isSolid(event.skill.vfx.body)) hits.loosed(event.origin, event.direction);
        else sparkle(palm?.x ?? event.origin.x + event.direction.x, palm?.y ?? PROJECTILE_VIEWS.height, palm?.z ?? event.origin.z + event.direction.z, color, event.skill.vfx.lightning === null ? 10 : EFFECTS.releaseSparks, { dirX: event.direction.x, dirZ: event.direction.z, spread: 0.9, speed: { min: 3, max: 9 }, lift: { min: -1, max: 2 }, gravity: 2 });
        if (event.team === 'player') flashLight(event.origin.x + event.direction.x * EFFECTS.boltLightReach, PROJECTILE_VIEWS.height, event.origin.z + event.direction.z * EFFECTS.boltLightReach, color, EFFECTS.boltLight * event.skill.vfx.light);
        break;
      case 'dash':
        if (event.skill.vfx.style === 'roll') dashTrails.land(event.origin, event.direction, color, foamOf(event.skill.vfx), wetFloor(world));
        break;
      case 'chain':
      case 'area':
      case 'revive':
      case 'summon':
      case 'beam':
      case 'blink':
        break;
    }
    if (event.actorId !== world.player.id) return;
    const landed: boolean = event.hits > 0 || delivery.type === 'nova';
    camera.addTrauma(event.skill.shake * (landed ? 1 : 0.2));
  };
  const onDamage = (event: Extract<WorldEvent, { type: 'damage' }>, world: World): void => {
    const skillColor: Color = colorOf(event.skill.vfx.color);
    hits.flash(event, skillColor);
    if (event.targetTeam === 'player') {
      if (event.targetId === world.player.id) {
        wash = washHit(wash);
        camera.punch(event.direction.x, event.direction.z, hurtKick(event.amount / world.player.maxLife));
      }
      hits.struck(event, skillColor, 'flesh');
      return;
    }
    if (!motion.reduced) spinContact(event, fires.embers, fires.flame);
    hits.struck(event, skillColor, matterOf(world, event.targetId, 'flesh'), girthOf(world, event.targetId));
  };

  const falls: DeathBursts = createDeathBursts({ spray: sparkle, ring, flashLight, colorOf, trauma: (amount: number): void => camera.addTrauma(amount), scatter: hitBurst.scatter, density: sparkScale, bone: BONE });

  const torches: TorchFlames = createTorchFlames(scene, EMBER, fires.embers);
  const storm: StormEffects = createStormEffects({ add, spray: sparkle, flame: fires.flame, embers: fires.embers, ring, burst, flashLight, colorOf, kit, addObject: (object: Object3D): void => void scene.add(object), trauma: (amount: number): void => camera.addTrauma(amount) });
  const shots: ProjectileViews = createProjectileViews({ scene, kit, waves, spray, ring, flashLight, colorOf, castPalm, tintOf: (projectileId: number): ShotTint | null => storm.tintOf(projectileId), landed: hits.landed, still: (): boolean => motion.reduced });

  return {
    get hurt(): number {
      return wash.level;
    },
    takeMoment(): MomentWeight | null {
      return feel.take();
    },
    lootTouched(touches: readonly LootTouch[]): void {
      for (const touch of touches) showTouch(burstKit, touch);
    },
    clickMarker(x: number, z: number, hostile: boolean): void {
      strokes.clickMarker(x, z, hostile);
      if (!hostile) spray(x, 0.12, z, DUST, 5, { speed: { min: 0.3, max: 1.2 }, lift: { min: 0.3, max: 1.1 }, life: { min: 0.3, max: 0.6 }, size: { min: 0.5, max: 1.1 }, gravity: 1.5, drag: 3 });
    },
    strikeRoad: (x: number, z: number): void => strikeMemory(strikeDeps, { x, z }, ROAD_STRIKE.radius, ROAD_STRIKE.tint),
    handle(events: readonly WorldEvent[], world: World): void {
      falls.handle(events, world);
      feel.kick(events, world);
      for (const event of events) {
        fires.take(event);
        if (!motion.reduced && event.type !== 'skill_impact') trails.take(event, world);
        storm.handle(event);
        switch (event.type) {
          case 'skill_start':
            onSkillStart(event, world);
            break;
          case 'skill_impact':
            onImpact(event, world, events);
            break;
          case 'heal':
            mends.touch(event.pos.x, event.pos.z, colorOf(event.skill.vfx.color));
            break;
          case 'skill_interrupt':
            cancelOwned(event.actorId);
            fightLight.cancel(event.actorId);
            break;
          case 'hazard':
            handleHazardBurst(burstKit, event, world);
            break;
          case 'guarded':
            handleGuardedBurst(burstKit, event);
            shimmers.shatter(event, world);
            break;
          case 'damage':
            feel.note(event, world);
            if (!event.burn) onDamage(event, world);
            break;
          case 'death':
            cancelOwned(event.actorId);
            fightLight.fall(event, world);
            streakGlow.handle(event, world);
            break;
          case 'tailwind_rise':
          case 'tailwind_end':
            streakGlow.handle(event, world);
            break;
          case 'projectile_spawn':
            shots.spawn(event.projectile, world);
            break;
          case 'projectile_end':
            shots.end(event, world);
            break;
          case 'minion_rise':
          case 'minion_fade':
            minionBurst(world, event, sparkle, colorOf);
            break;
          case 'surge':
            onFlash(1);
            camera.addTrauma(0.35);
            break;
          case 'level_up':
            if (event.hero === world.player.id) lightHero({ camera, light: levelLight, flashes, still: motion.reduced }, event.hero, world.player.pos);
            handleWorldBurst(burstKit, event, world);
            break;
          case 'stood_again':
            lightHero({ camera, light: levelLight, flashes, still: motion.reduced }, event.hero, event.pos);
            break;
          case 'monster_spawn':
          case 'pickup':
          case 'player_respawn':
          case 'checkpoint':
          case 'boss_defeated':
          case 'boss_phase':
          case 'chest_opened':
          case 'cache_opened':
          case 'flask_used':
            handleWorldBurst(burstKit, event, world);
            break;
          case 'aggro': {
            const alerted: MonsterState | undefined = world.monsters.find((candidate: MonsterState): boolean => candidate.id === event.monsterId);
            if (alerted !== undefined) monsterFx.onAggro(alerted, world);
            break;
          }
          case 'revive':
            handleReviveBurst(burstKit, event, world);
            break;
          case 'moment_strike':
            strikeMemory(strikeDeps, event.moment.pos, event.moment.def.radius, event.moment.def.tint);
            break;
          case 'bark':
          case 'minion_strike':
          case 'scene_lead':
          case 'scene_ward':
          case 'boss_held':
          case 'count_broken':
          case 'piece_unsealed':
          case 'flask_upgraded':
          case 'flasks_refilled':
          case 'empowered':
          case 'monster_remove':
          case 'drop':
          case 'area':
          case 'burn':
          case 'soak':
          case 'stun':
          case 'mend':
          case 'channel_end':
          case 'chain':
          case 'beam':
          case 'blink':
          case 'brand':
          case 'skill_unlocked':
          case 'chart_point':
          case 'xp':
          case 'surge_cleared':
          case 'armed':
          case 'notice':
          case 'portal':
          case 'glitch_start':
          case 'glitch_end':
          case 'glitch_word':
          case 'unison_look':
          case 'unison_flinch':
          case 'moment_mark':
          case 'moment_woke':
          case 'moment_ended':
          case 'item_found':
          case 'item_identified':
          case 'moment_gone':
          case 'moment_chest':
          case 'run_set':
          case 'descent_warden':
          case 'run_ended':
          case 'stair_opened':
          case 'hoard_lost':
          case 'hoard_won':
          case 'path_marked':
          case 'character_changed': case 'powers_changed':
          case 'zone_changed':
          case 'wake':
          case 'flash_seam':
          case 'encounter_nearing':
          case 'encounter_shown':
          case 'explored':
          case 'dialogue_line':
          case 'dialogue_closed':
          case 'quest_started':
          case 'quest_advanced':
          case 'act_ended':
          case 'flags_changed':
          case 'triggered':
          case 'quest_completed':
          case 'waypoint_unlocked':
          case 'exit_locked':
            break;
          case 'hero_step': heroFootfall(particles, world, event, motion.reduced); break;
        }
      }
      if (!motion.reduced && events.length > 0) debris(events, thrown());
    },
    setTorches(points: readonly FlameSite[]): void {
      torches.place(points);
    },
    clear(): void {
      streakGlow.clear();
      trails.clear();
      transients.clear();
      shots.clear();
      clock.clear();
      sparks.clear();
      flashes.clear();
      kit.clear();
      dashTrails.clear();
      wake.clear();
      levelLight.clear();
      falls.clear();
      hits.clear();
      storm.clear();
      waves.clear();
      fires.clear();
      flightFx.clear();
      monsterFx.clear();
      fightLight.clear();
      tethers.clear();
      shimmers.clear();
      telegraphs.clear();
      clearSkillLights();
    },
    showWorn: (pieces: readonly WornPiece[], world: World): Color | null => lightWorn(flashes, motion.reduced ? null : spray, pieces, world),
    showKeepers: (): (() => void) => warmup.show(),
    update(dt: number, world: World): void {
      dashTrails.update(dt, world);
      if (motion.reduced) trails.clear();
      else trails.update(dt, renderBudget().name === 'mobile');
      if (motion.reduced) wake.clear();
      else wake.update(dt, world);
      levelLight.update(dt, world);
      waves.update(dt, (owner: number): Vec2 | null => findActor(world, owner)?.pos ?? null);
      fires.update(dt, world);
      flightFx.update(dt, world);
      monsterFx.update(dt, world);
      fightLight.update(dt, world);
      tethers.update(dt, world);
      shimmers.update(dt, world);
      storm.update(dt, world);
      telegraphs.update(dt, world);
      transients.update(dt);
      kit.update(dt);
      falls.update(dt);
      sparks.emit(world.zone.floorHeight);
      hits.update(dt, world);
      shots.update(dt, world);
      warmup.update(dt);
      flashes.update(dt);
      syncSkillLights(world, colorOf, renderBudget().name === 'mobile' ? SKILL_LIGHTS.mobileSlots : SKILL_LIGHTS.slots, flashes.withBounce(clock.update(world, shots.handLights)));
      streakGlow.update(dt, world);
      wash = stepWash(wash, world.player.maxLife > 0 ? world.player.life / world.player.maxLife : 1, dt);
      torches.update(dt, world.time);
    },
  };
}
