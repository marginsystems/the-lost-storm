import { stepShade, type ShadeMotion } from './shadow-shade.ts';
import { findHero } from '../../sim/world/heroes.ts';
import { withHeroCombat, type HeroCombatView } from './hero-combat.ts';
import { standHeight } from '../../sim/nav/climb.ts';
import { drawnBy, SEES_ALL, type Sight } from './sight.ts';
import { Color, type AnimationClip, type Box3, type Object3D, type Scene } from 'three';
import type { Content, MonsterDef, ZoneDef } from '../../sim/content/types.ts';
import { browserPacer, type FramePacer } from './paced-work.ts';
import { HERO, heroOf, heroRig } from '../../sim/hero.ts';
import { plainHero } from '../../sim/appearance.ts';
import { heroBase, wearKey, wornWearables } from '../../sim/wear.ts';
import { wakeStage } from '../../sim/world/wake.ts';
import { wakePose } from './wake-pose.ts';
import type { ActorState, MonsterState, PlayerState, World, WorldEvent } from '../../sim/world/types.ts';
import { ACTOR, createActorView, poseOf, type ActorPose, type ActorView, type SyncOptions } from './actor-view.ts';
import { createHeroViews, type HeroViews } from './hero-views.ts';
import { instantiateRig, type CharacterLibrary, type LoadedRig } from './character-loader.ts';
import { loadedHeroRig, wornOn } from './character-library.ts';
import { dressRig, heroClothesReady, holdEquipped } from './hero-gear.ts';
import { type GhostUniforms } from './ghost-material.ts';
import { createGhostStandIn, type GhostStandIn } from '../glitch/ghost.ts';
import { echoFade } from '../../sim/world/moments.ts';
import { unisonOf } from '../../sim/world/unison.ts';
import { HERO_PUSH, pushOnHero, reelAnimation, type HeroPush } from '../../sim/world/hero-push.ts';
import type { ParticleSystem } from './particles.ts';
import { watchMotion, type MotionWatch } from './effect-kit.ts';
import { createActorGuard, readyToInspect, setOffView, type ActorGuard } from './actor-guard.ts';
import { warnInConsole } from '../backend/console-log.ts';
import { bodyArrived, chooseBody, type BodyChoice } from './body-choice.ts';
import { SOAK_COLOR, SOAK_LOOK, soakDried, soakedFor, stepSoak, type Soaking } from './soak-look.ts';
import { stepWade, waded, wadeDepth, type Wading } from './wade-look.ts';
import { wadeOf } from '../../sim/world/wade.ts';
import { countShadeOf, createCountLook, type CountLook, type CountShade } from './count-look.ts';
import { createPresenceLook } from './presence-look.ts';
import type { PresenceLook } from './presence-look.ts';
import { createRankLook, type RankLookView } from './rank-look.ts';
import { startSwap, stepSwap, type BodySwap, type SwapMix } from './body-swap.ts';
import { createMonsterAccents, restAccent } from './monster-accent.ts';
import { createMonsterBodyMaker, echoLook, fadeEcho, showBody, type EchoLook, type MonsterBodyMaker } from './monster-body.ts';
import { createMonsterPool, type MonsterPool } from './monster-pool.ts';
import { zoneBodies } from './zone-bodies.ts';
import { strikeHolds, type StrikeHolds } from './strike-holds.ts';
import { raiseBodies } from './body-raise.ts';
import { createBodyRemains, type BodyRemains } from './body-remains.ts';
import { createNpcBodies, type NpcBodies } from './npc-bodies.ts';
import { createMinionViews, type MinionViews } from './minion-views.ts';

export const ACTORS = {
  monsterFlash: 1,
  burnFlash: 0.35,
  playerFlash: 0.4,
  defaultHeight: 2.2,
  blockTime: 0.35,
  reelTime: 0.85,
  turnRim: 4,
  leaveTime: 1.2,
  warnWearAfter: 4,
} as const;

interface MonsterEntry {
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

interface LeavingEcho {
  readonly entry: MonsterEntry;
  readonly ghost: GhostUniforms;
  age: number;
}

export interface Actors {
  sync(dt: number, world: World, hoveredId: number | null, fxWorld?: World): void;
  handle(events: readonly WorldEvent[], world: World): void;
  refreshWear(world: World): void;
  heightOf(actorId: number): number;
  headRiseOf(actorId: number, dt: number): number;
  boundsOf(actorId: number, out: Box3): boolean;
  emote(this: void, once: AnimationClip | null, hold: AnimationClip | null): void;
  hero(): Object3D;
  standIns(zone: ZoneDef): Object3D[];
  raise(world: World): Promise<void>;
}

const HIT_WHITE: Color = new Color(0xffffff);
const HIT_BURN: Color = new Color(0xff8a3a);
const HIT_RED: Color = new Color(0xff6040);

function standDown(view: ActorView): void {
  view.rig.setGear([]);
  view.standDown();
}

function stillPose(actor: ActorState): ActorPose {
  return { pos: actor.pos, facing: actor.facing, motion: 'still', gait: 0, knockTime: 0, busy: false, held: false, beat: null, deadTime: 0 };
}

export function createActors(scene: Scene, library: CharacterLibrary, world: World, feather: boolean, sight: Sight = SEES_ALL, particles: ParticleSystem | null = null, pacer: FramePacer = browserPacer()): Actors {
  const content: Content = world.content;
  const motion: MotionWatch = watchMotion();
  const heroView = (loaded: LoadedRig, hero: PlayerState): HeroCombatView => {
    const plain: boolean = plainHero(heroOf(content, hero.hero).id);
    const view: ActorView = createActorView(instantiateRig(loaded, library, { tint: content.player.tint, glow: content.player.color, ghost: null, feather, secondaryMotion: plain, ...(hero.appearance === undefined ? {} : { appearance: hero.appearance }) }, 'together'), HERO.size, hero.facing, undefined, undefined, plain);
    holdEquipped(content, view.rig, hero.equipped);
    dressRig(content, view.rig, heroBase(content, loaded.def.id, hero.appearance), hero.equipped);
    scene.add(view.rig.root);
    return withHeroCombat(view, scene, particles);
  };
  const playerRig: LoadedRig | undefined = loadedHeroRig(content, library, world.player);
  if (playerRig === undefined) throw new Error(`Player rig "${heroRig(content, world.player.hero)}" was not loaded`);
  let playerView: HeroCombatView = heroView(playerRig, world.player);
  let playerAppearance: PlayerState['appearance'] = world.player.appearance;
  const rivals: HeroViews<HeroCombatView> = createHeroViews((hero: PlayerState): HeroCombatView | null => {
    const loaded: LoadedRig | undefined = loadedHeroRig(content, library, hero);
    return loaded === undefined || !heroClothesReady(content, library, loaded, hero) ? null : heroView(loaded, hero);
  });
  rivals.each(world, (): void => undefined);
  const soaks: Map<number, Soaking> = new Map<number, Soaking>();
  const wades: Map<number, Wading> = new Map<number, Wading>();
  const sinkOf = (current: World, monster: MonsterState, height: number, dt: number): number => {
    const wanted: number = wadeOf(current, monster) === null ? 0 : 1;
    const wading: Wading | undefined = wades.get(monster.id) ?? (wanted === 0 ? undefined : { value: 0, speed: 0 });
    if (wading === undefined) return 0;
    stepWade(wading, wanted, dt);
    if (waded(wading)) wades.delete(monster.id);
    else wades.set(monster.id, wading);
    return wading.value * wadeDepth(height);
  };
  const strikes: StrikeHolds = strikeHolds();
  const countLook: CountLook = createCountLook(scene);
  const presenceLook: PresenceLook = createPresenceLook(scene);
  const rankLook: RankLookView = createRankLook();
  const countShades: Map<number, { readonly motion: ShadeMotion; color: Color }> = new Map<number, { readonly motion: ShadeMotion; color: Color }>();
  const standChosen = (current: World): void => {
    const loaded: LoadedRig | undefined = loadedHeroRig(content, library, current.player);
    if (loaded === undefined || (playerView.rig.def.id === loaded.def.id && playerAppearance === current.player.appearance)) return;
    if (!heroClothesReady(content, library, loaded, current.player)) return;
    playerView.dispose();
    playerView = heroView(loaded, current.player);
    playerAppearance = current.player.appearance;
  };
  const dressHero = (current: World): void => {
    standChosen(current);
    holdEquipped(content, playerView.rig, current.player.equipped);
    dressRig(content, playerView.rig, heroBase(content, playerView.rig.def.id, current.player.appearance), current.player.equipped);
    rivals.each(current, (hero: PlayerState, view: HeroCombatView): void => {
      holdEquipped(content, view.rig, hero.equipped);
      dressRig(content, view.rig, heroBase(content, view.rig.def.id, hero.appearance), hero.equipped);
    });
  };
  const librarySize = (): number => library.rigs.size + library.wearables.size + library.attachments.size;
  let dressedWith: number = librarySize();
  const monsters: Map<number, MonsterEntry> = new Map<number, MonsterEntry>();
  const accents = createMonsterAccents();
  const npcs: NpcBodies = createNpcBodies(scene, library, content, feather);
  let shownZone: World['zone'] | null = null;

  const leaving: LeavingEcho[] = [];
  const minionViews: MinionViews = createMinionViews(scene, library, content, feather);

  const makeBody: MonsterBodyMaker = createMonsterBodyMaker(library, content, feather);
  const pool: MonsterPool<ActorView> = createMonsterPool<ActorView>({
    make: (def: MonsterDef): ActorView | null => makeBody({ def, facing: 0 }),
    rest(view: ActorView): void {
      view.detach();
      restAccent(view.rig, HIT_WHITE);
      view.rig.setShade(HIT_WHITE, 0, false, 0);
    },
    pacer,
    warn: warnInConsole,
  });
  let raiseRound: number = 0;

  const guard: ActorGuard = createActorGuard(warnInConsole);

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

  const remains: BodyRemains<MonsterEntry> = createBodyRemains<MonsterEntry>(retire);
  const unloaded = (def: MonsterDef, rig: LoadedRig): string[] => [
    ...wornOn(rig, wornWearables(content, def.rig, def.wear, null)).filter((id: string): boolean => !library.wearables.has(wearKey(rig.def.frame, id))),
    ...def.gear.filter((id: string): boolean => !library.attachments.has(id)),
  ];

  const bodyFor = (monster: MonsterState, echo: EchoLook | null, partial: boolean, rig: LoadedRig | undefined): ActorView | null => {
    const pooled: ActorView | null = partial || echo !== null ? null : pool.take(monster.def);
    if (pooled === null) return makeBody({ def: monster.def, facing: monster.facing, echo, partial, rig });
    pooled.face(monster.facing);
    pooled.revive();
    return pooled;
  };

  const entryFor = (current: World, monster: MonsterState, placed: boolean): MonsterEntry | null => {
    const existing: MonsterEntry | undefined = monsters.get(monster.id);
    if (existing !== undefined) return existing;
    const choice: BodyChoice<LoadedRig> = chooseBody(library.rigs, monster.def.rig, content.rigs.get(monster.def.rig)?.frame ?? null, playerView.rig.def.id);
    if (choice.kind === 'none') return null;
    const standIn: boolean = choice.kind === 'stand_in';
    const missing: string[] = unloaded(monster.def, choice.rig);
    const partial: boolean = standIn || missing.length > 0;
    if (standIn) warnLate(monster.def.rig, `${monster.def.id} (#${monster.id})`);
    const echo: EchoLook | null = echoLook(current, monster);
    const view: ActorView | null = bodyFor(monster, echo, partial, standIn ? choice.rig : undefined);
    if (view === null) return null;
    scene.add(view.rig.root);
    const entry: MonsterEntry = { def: monster.def, view, spawnTime: Math.max(monster.spawnTime, 1e-3), echo, partial, standIn, placed, checked: false, warnWearAt: partial ? current.time + ACTORS.warnWearAfter : null, swap: null };
    monsters.set(monster.id, entry);
    if (monster.yielded) standDown(view);
    else if (!monster.alive) view.die();
    return entry;
  };

  const rebuilt = (monster: MonsterState, entry: MonsterEntry, time: number): MonsterEntry => {
    if ((!entry.standIn && !entry.partial) || entry.swap !== null) return entry;
    const own: LoadedRig | undefined = library.rigs.get(monster.def.rig);
    if (own === undefined || !monster.alive) return entry;
    const missing: string[] = unloaded(monster.def, own);
    if (!bodyArrived(entry, true, missing)) {
      if (entry.warnWearAt !== null && time >= entry.warnWearAt) {
        guard.missing(monster.id, monster.def.id, missing.join(', '));
        entry.warnWearAt = null;
      }
      return entry;
    }
    const view: ActorView | null = makeBody({ def: monster.def, facing: monster.facing, echo: entry.echo, partial: missing.length > 0, rig: own });
    if (view === null) return entry;
    showBody(view, entry.echo, 0);
    scene.add(view.rig.root);
    const next: MonsterEntry = { ...entry, view, partial: missing.length > 0, standIn: false, checked: false, warnWearAt: missing.length > 0 ? time + ACTORS.warnWearAfter : null, swap: startSwap(entry.view) };
    monsters.set(monster.id, next);
    return next;
  };

  const viewOf = (actorId: number): ActorView | null => {
    if (actorId === world.player.id) return playerView;
    return rivals.view(actorId) ?? monsters.get(actorId)?.view ?? npcs.view(actorId) ?? null;
  };
  const fell = (actorId: number, current: World): void => {
    const fallen: MonsterState | undefined = current.monsters.find((candidate: MonsterState): boolean => candidate.id === actorId);
    const view: ActorView | null = viewOf(actorId);
    if (fallen?.yielded === true && view !== null) standDown(view);
    else view?.die();
    monsters.get(actorId)?.swap?.old.die();
  };

  const heroGhost: GhostStandIn = createGhostStandIn();
  return {
    emote: (once: AnimationClip | null, hold: AnimationClip | null): void => playerView.gesture(once, hold, false),
    hero: (): Object3D => playerView.rig.root,
    standIns(zone: ZoneDef): Object3D[] {
      const bodies: Object3D[] = pool.prepare(zoneBodies(content, zone)).map((view: ActorView): Object3D => view.rig.root);
      return [...bodies, heroGhost.of(playerView.rig.root)];
    },
    raise(current: World): Promise<void> {
      const round: number = raiseRound;
      shownZone = null;
      return raiseBodies(current, { body: (monster: MonsterState): Object3D | null => entryFor(current, monster, true)?.view.rig.root ?? null, pacer, live: (): boolean => round === raiseRound });
    },
    refreshWear(current: World): void {
      dressHero(current);
    },
    boundsOf(actorId: number, out: Box3): boolean {
      const view: ActorView | null = viewOf(actorId);
      if (view === null || !view.rig.root.visible) return false;
      view.bounds(out);
      return !out.isEmpty();
    },
    heightOf(actorId: number): number {
      return viewOf(actorId)?.height ?? ACTORS.defaultHeight;
    },
    headRiseOf(actorId: number, dt: number): number {
      return viewOf(actorId)?.headRise(dt) ?? ACTORS.defaultHeight;
    },
    sync(dt: number, current: World, hoveredId: number | null, fxWorld: World = current): void {
      pool.buildSpares();
      const floorAt = (x: number, z: number): number => standHeight(current.zone, current.content.props, x, z);
      for (const id of strikes.step(dt)) fell(id, current);
      sight.refresh();
      const sameZone: boolean = shownZone === current.zone;
      const settingUp: boolean = !sameZone || dt <= 0;
      shownZone = current.zone;
      const seen = (view: ActorView, x: number, floor: number, z: number): boolean => sight.sees(x, floor + view.height / 2, z, view.height);
      const draw = (view: ActorView, x: number, floor: number, z: number): void => {
        setOffView(view.rig.root, !drawnBy(sight, x, floor, z, view.height));
      };
      minionViews.sync(dt, fxWorld, { floorAt, seen, draw });
      standChosen(current);
      countLook.update(dt, current);
      presenceLook.update(dt, current);
      rankLook.update(dt, current);
      if (librarySize() !== dressedWith) {
        dressedWith = librarySize();
        dressHero(current);
      }
      holdEquipped(content, playerView.rig, current.player.equipped);
      playerView.wake(current.wake === null ? null : wakePose(wakeStage(current.wake.plan, current.wake.elapsed), current.wake.elapsed));
      playerView.combat(dt, current.time, current.player);
      playerView.sync(dt * strikes.rate(current.player.id), poseOf(current.player, null), { rise: 1, floor: floorAt(current.player.pos.x, current.player.pos.z), turnRate: ACTOR.turnRate, seen: true, runningLean: !motion.reduced && current.player.action === null, reducePhysiqueMotion: motion.reduced });
      rivals.each(current, (hero: PlayerState, view: HeroCombatView): void => {
        holdEquipped(content, view.rig, hero.equipped);
        const floor: number = floorAt(hero.pos.x, hero.pos.z);
        draw(view, hero.pos.x, floor, hero.pos.z);
        view.setHover(hero.id === hoveredId);
        view.combat(dt, current.time, hero);
        view.sync(dt * strikes.rate(hero.id), poseOf(hero, null), { rise: 1, floor, turnRate: ACTOR.turnRate, seen: seen(view, hero.pos.x, floor, hero.pos.z), runningLean: !motion.reduced && hero.action === null, reducePhysiqueMotion: motion.reduced });
      });
      rivals.sweep(current);
      for (const monster of current.monsters) {
        const found: MonsterEntry | null = entryFor(current, monster, settingUp);
        if (found === null) continue;
        const entry: MonsterEntry = rebuilt(monster, found, current.time);
        remains.see(monster);
        const turning: number = 1 - monster.spawnTime / entry.spawnTime;
        if (entry.echo !== null) {
          entry.echo.ghost.tint.value.copy(entry.echo.from).lerp(entry.echo.to, turning);
          entry.echo.ghost.rim.value = 1 + (1 - turning) * ACTORS.turnRim;
          const fade: number = echoFade(current, monster.id);
          if (fade > 0) fadeEcho(entry.view, entry.echo.ghost, fade);
        }
        const soaking: Soaking | undefined = soaks.get(monster.id);
        if (soaking !== undefined) {
          const wetness: number = stepSoak(soaking, dt);
          entry.view.rig.setShade(SOAK_COLOR, wetness * SOAK_LOOK.tint, false, wetness);
        }
        if (soaking !== undefined && soakDried(soaking)) soaks.delete(monster.id);
        const wanted: CountShade | null = countShadeOf(current, monster);
        const counted = countShades.get(monster.id) ?? (wanted === null ? undefined : { motion: { value: 0, speed: 0 }, color: wanted.color });
        if (counted !== undefined) {
          if (wanted !== null) counted.color = wanted.color;
          stepShade(counted.motion, wanted?.mix ?? 0, dt);
          if (soaking === undefined) entry.view.rig.setShade(counted.color, counted.motion.value, false, 0);
          if (wanted === null && counted.motion.value === 0) countShades.delete(monster.id);
          else countShades.set(monster.id, counted);
        }
        if (entry.echo === null) accents.show(monster, entry.view.rig, rankLook.rimOf(monster.id), dt);
        entry.view.setHover(monster.id === hoveredId);
        const floor: number = floorAt(monster.pos.x, monster.pos.z);
        draw(entry.view, monster.pos.x, floor, monster.pos.z);
        if (monster.alive) guard.keep(monster.id, entry.view.rig.root, scene, monster.def.id);
        const pose: ActorPose = monster.yielded ? stillPose(monster) : poseOf(monster, unisonOf(current, monster) === null ? null : current.time);
        const placed: SyncOptions = { reducePhysiqueMotion: motion.reduced, rise: entry.echo === null && !entry.placed ? turning : 1, floor, turnRate: ACTOR.turnRate, seen: seen(entry.view, monster.pos.x, floor, monster.pos.z), sink: entry.view.rig.def.lift > 0 ? 0 : sinkOf(current, monster, entry.view.height, dt) };
        const held: number = dt * strikes.rate(monster.id);
        entry.view.sync(held, pose, placed);
        if (entry.swap !== null) {
          const mix: SwapMix = stepSwap(entry.swap, dt);
          const shown: number = 1 - (entry.echo === null ? 0 : echoFade(current, monster.id));
          showBody(entry.view, entry.echo, mix.incoming * shown);
          showBody(entry.swap.old, entry.echo, mix.outgoing * shown);
          entry.swap.old.sync(held, pose, placed);
          if (mix.done) {
            entry.swap.old.dispose();
            entry.swap = null;
          }
        }
        if (!entry.checked && readyToInspect({ checked: entry.checked, alive: monster.alive, swapping: entry.swap !== null, fadingOut: entry.echo !== null && echoFade(current, monster.id) !== 0 })) {
          entry.checked = true;
          if (!guard.inspect(monster.id, entry.view.rig.root, monster.def.id)) {
            entry.view.rig.setGear([]);
            entry.view.rig.setWear([], []);
          }
        }
      }
      for (let index: number = leaving.length - 1; index >= 0; index -= 1) {
        const echo: LeavingEcho | undefined = leaving[index];
        if (echo === undefined) continue;
        echo.age += dt;
        fadeEcho(echo.entry.view, echo.ghost, Math.min(1, echo.age / ACTORS.leaveTime));
        if (echo.entry.swap !== null) fadeEcho(echo.entry.swap.old, echo.ghost, Math.min(1, echo.age / ACTORS.leaveTime));
        if (echo.age < ACTORS.leaveTime) continue;
        retire(echo.entry);
        leaving.splice(index, 1);
      }
      remains.step(dt, { turnRate: ACTOR.turnRate, floorAt, draw, seen });
      npcs.sync(dt, current.npcs, { fadesIn: !settingUp, sameZone, hoveredId, floorAt, draw, seen });
    },
    handle(events: readonly WorldEvent[], current: World): void {
      const guarded: Set<number> = new Set<number>();
      countLook.handle(events);
      strikes.handle(events, current);
      minionViews.handle(events);
      for (const event of events) {
        switch (event.type) {
          case 'skill_start':
            if (event.skill.press?.type === 'travel') viewOf(event.actorId)?.standDown();
            else viewOf(event.actorId)?.startAction(event.skill.animation, event.windup, event.recovery);
            break;
          case 'skill_interrupt':
            viewOf(event.actorId)?.interrupt();
            break;
          case 'soak':
            soakedFor(soaks, event.targetId, event.duration);
            break;
          case 'minion_rise':
          case 'minion_strike':
          case 'minion_fade':
          case 'stun':
          case 'mend':
          case 'heal':
            break;
          case 'damage': {
            const hero: PlayerState | null = findHero(current, event.targetId);
            const view: ActorView | null = viewOf(event.targetId);
            if (view === null) break;
            const isPlayer: boolean = hero !== null;
            const pushed: HeroPush | null = hero !== null && !event.burn && !event.shoveGraced && !event.killed && hero.action === null ? pushOnHero(hero, event.skill.knockback, event.direction) : null;
            const stagger: boolean = hero !== null ? hero.action === null && (!hero.moving || (pushed !== null && pushed.reaction !== 'none')) : event.staggered === true;
            const struck: HeroPush | null = stagger ? pushed : null;
            const reeled: boolean = struck?.reaction === 'reel' && struck.side !== null && (view.startAction(reelAnimation(struck.side), 0, ACTORS.reelTime) || view.startAction(HERO_PUSH.reelAnimation, 0, ACTORS.reelTime));
            if (event.burn) view.hit(HIT_BURN, ACTORS.burnFlash, false);
            else view.hit(isPlayer ? HIT_RED : HIT_WHITE, isPlayer ? ACTORS.playerFlash : ACTORS.monsterFlash, stagger && !reeled && !event.killed && !guarded.has(event.targetId));
            break;
          }
          case 'guarded': {
            const monster: MonsterState | undefined = current.monsters.find((candidate: MonsterState): boolean => candidate.id === event.monsterId);
            const midSwing: boolean = monster?.action?.phase === 'windup';
            const played: boolean = !midSwing && (viewOf(event.monsterId)?.startAction(event.broken ? 'guard_break' : 'block', 0, event.broken ? (monster?.stagger ?? ACTORS.blockTime) : ACTORS.blockTime) ?? false);
            if (played || !event.broken) guarded.add(event.monsterId);
            break;
          }
          case 'death':
            if (event.team === 'player') fell(event.actorId, current);
            break;
          case 'unison_look':
            for (const id of event.monsterIds) viewOf(id)?.glance(event.turn);
            break;
          case 'unison_flinch':
            for (const id of event.monsterIds) viewOf(id)?.flinch(event.time);
            break;
          case 'player_respawn':
            viewOf(event.hero)?.revive();
            break;
          case 'character_changed':
            dressHero(current);
            break;
          case 'monster_remove': {
            const entry: MonsterEntry | undefined = monsters.get(event.monsterId);
            guard.forget(event.monsterId);
            soaks.delete(event.monsterId);
            wades.delete(event.monsterId);
            countShades.delete(event.monsterId);
            strikes.forget(event.monsterId);
            if (entry !== undefined) {
              if (remains.lay(entry, entry.view, event.monsterId, entry.echo === null && entry.swap === null, events)) monsters.delete(event.monsterId);
              else if (entry.echo === null) retire(entry);
              else leaving.push({ entry, ghost: entry.echo.ghost, age: entry.echo.ghost.dissolve.value * ACTORS.leaveTime });
              monsters.delete(event.monsterId);
            }
            break;
          }
          case 'zone_changed':
            pool.forgetSpares();
            raiseRound += 1;
            playerView.clearCombat();
            rivals.each(current, (_hero: PlayerState, view: HeroCombatView): void => view.clearCombat());
            strikes.clear();
            soaks.clear();
            wades.clear();
            countShades.clear();
            for (const entry of monsters.values()) retire(entry);
            monsters.clear();
            for (const echo of leaving.splice(0, leaving.length)) retire(echo.entry);
            remains.clear();
            break;
          case 'skill_impact':
          case 'channel_end':
          case 'hazard':
          case 'checkpoint':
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
          case 'boss_phase':
          case 'boss_defeated':
          case 'bark':
          case 'scene_lead':
          case 'scene_ward':
          case 'flask_used':
          case 'boss_held':
          case 'count_broken':
          case 'piece_unsealed':
          case 'flask_upgraded':
          case 'flasks_refilled':
          case 'empowered':
          case 'projectile_spawn':
          case 'projectile_end':
          case 'monster_spawn':
          case 'aggro':
          case 'drop':
          case 'pickup':
          case 'area':
          case 'chain':
          case 'beam':
          case 'blink':
          case 'burn':
          case 'brand':
          case 'tailwind_rise':
          case 'tailwind_end':
          case 'skill_unlocked':
          case 'chart_point':
          case 'xp':
          case 'level_up':
          case 'surge':
          case 'surge_cleared':
          case 'armed':
          case 'notice':
          case 'portal':
          case 'hero_step':
          case 'wake':
          case 'flash_seam':
          case 'encounter_nearing':
          case 'encounter_shown':
          case 'revive':
          case 'explored':
          case 'glitch_start':
          case 'glitch_end':
          case 'glitch_word':
          case 'moment_mark':
          case 'moment_strike':
          case 'moment_woke':
          case 'moment_ended':
          case 'item_found':
          case 'item_identified':
          case 'moment_gone':
          case 'moment_chest':
          case 'chest_opened':
          case 'cache_opened':
          case 'run_set':
          case 'descent_warden':
          case 'run_ended':
          case 'path_marked':
            break;
        }
      }
    },
  };
}
