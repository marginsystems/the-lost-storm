import { awaitedPeople } from '../../sim/world/awaited.ts';
import { findHero } from '../../sim/world/heroes.ts';
import { bladeImpact, type BladeImpact } from './blade-impact.ts';
import type { BladeSwings } from './blade-swings.ts';
import { withHeroCombat, type HeroCombatView } from './hero-combat.ts';
import { rollThreat } from './roll-turn.ts';
import { swordRange } from './sword-reach.ts';
import { standHeight } from '../../sim/nav/climb.ts';
import { drawnBy, SEES_ALL, type Sight } from './sight.ts';
import { Color, type AnimationClip, type Box3, type Object3D, type Scene, Vector3 } from 'three';
import type { Content, MonsterDef, ZoneDef } from '../../sim/content/types.ts';
import { browserPacer, PACED_WORK, stepPaced, workPaced, type FramePacer } from './paced-work.ts';
import { joinWaiting } from './joined-body.ts';
import { HERO, heroRig } from '../../sim/hero.ts';
import { heroBase } from '../../sim/wear.ts';
import { wakeStage } from '../../sim/world/wake.ts';
import { wakePose } from './wake-pose.ts';
import type { ActorState, Equipment, MonsterState, NpcState, PlayerState, World, WorldEvent } from '../../sim/world/types.ts';
import { blowOn, heroImpact, impactFlash, type Blow } from './body-recoil.ts';
import { ACTOR, createActorView, poseOf, type ActorPose, type ActorView, type SyncOptions } from './actor-view.ts';
import { createHeroViews, type HeroViews } from './hero-views.ts';
import type { CharacterLibrary, LoadedRig, RigInstance } from './character-loader.ts';
import { loadedHeroRig } from './character-library.ts';
import type { GearCompiler, GearReady } from './gear-ready.ts';
import { heroGearReady } from './hero-gear-ready.ts';
import { createHeroDresser, type HeroDresser } from './dressed-hero.ts';
import { dressRig, heroClothesReady, holdEquipped } from './hero-gear.ts';
import { unloadedPieces } from './unloaded-pieces.ts';
import { createGhostStandIn, type GhostStandIn } from '../glitch/ghost.ts';
import { unisonOf } from '../../sim/world/unison.ts';
import { HERO_PUSH, pushOnHero, reelAnimation, type HeroPush } from '../../sim/world/hero-push.ts';
import type { ParticleSystem } from './particles.ts';
import type { Landing } from './fall-dust.ts';
import { raiseFallDust } from './fall-dust.ts';
import { watchMotion, type MotionWatch } from './effect-kit.ts';
import { createActorGuard, readyToInspect, setOffView, type ActorGuard } from './actor-guard.ts';
import { warnInConsole } from '../backend/console-log.ts';
import { createMonsterTints, type MonsterTints } from './monster-tints.ts';
import { createMonsterRoster, standDown, type MonsterEntry, type MonsterRoster } from './monster-roster.ts';
import { createMonsterRange, type MonsterRange } from './monster-range.ts';
import { stirStorm, stormRise } from './ghost-storm.ts';
import { createLeavingEchoes, type LeavingEchoes } from './leaving-echoes.ts';
import { echoGone } from './slain-echo.ts';
import { createWornWatch, type WornPiece, type WornWatch } from './worn-light.ts';
import { createCountLook, type CountLook } from './count-look.ts';
import { createPresenceLook } from './presence-look.ts';
import type { PresenceLook } from './presence-look.ts';
import { createRankLook, type RankLookView } from './rank-look.ts';
import { stepSwap, type SwapMix } from './body-swap.ts';
import { createInnerLights, type InnerLights } from './inner-lights.ts';
import { createMonsterAccents } from './monster-accent.ts';
import type { NoticeBeats } from './notice-beats.ts';
import { createHeroReturn, type HeroReturn } from './hero-return.ts';
import { huntedAt } from './hunting-gaze.ts';
import { createKneelers, type Kneelers } from './monster-kneel.ts';
import { createNoticeBeats } from './notice-beats.ts';
import { showBody } from './monster-body.ts';
import { strikeHolds, type StrikeHolds } from './strike-holds.ts';
import { raiseRoster } from './body-raise.ts';
import { createBodyRemains, type BodyRemains } from './body-remains.ts';
import { raiseBodiesAhead } from './bodies-ahead.ts';
import { createNpcBodies, type NpcBodies } from './npc-bodies.ts';
import type { BodyWarmer } from './company-bodies.ts';
import { createMinionViews, type MinionViews } from './minion-views.ts';
import { createContactShadowPool, type ContactShadowPool } from './contact-shadow.ts';

export const ACTORS = {
  monsterFlash: 1,
  burnFlash: 0.35,
  playerFlash: 0.4,
  defaultHeight: 2.2,
  blockTime: 0.35,
  reelTime: 0.85,
  turnRim: 4,
} as const;

export interface Actors {
  sync(dt: number, world: World, hoveredId: number | null, fxWorld?: World): void;
  handle(events: readonly WorldEvent[], world: World): void;
  refreshWear(world: World): void;
  takeWorn(world: World): readonly WornPiece[];
  lightBody(color: Color, strength: number): void;
  readonly bladeImpact: BladeImpact;
  castPalm(this: void, actorId: number): Vector3 | null;
  heightOf(actorId: number): number;
  headRiseOf(actorId: number, dt: number): number;
  boundsOf(actorId: number, out: Box3): boolean;
  emote(this: void, once: AnimationClip | null, hold: AnimationClip | null): void;
  hero(): Object3D;
  fitGear(equipped: Equipment, compile: GearCompiler): Promise<boolean>;
  prepareHero(current: World): Promise<void>;
  prepareZone(current: World): Promise<Object3D[]>;
  standIns(zone: ZoneDef): Object3D[];
  raiseAhead(current: World, zone: ZoneDef, pacer: FramePacer): Promise<readonly Object3D[]>;
  raise(world: World, characters?: Promise<unknown>): Promise<void>;
}

const HIT_STEEL: Color = new Color(0xa7998a);
const HIT_BURN: Color = new Color(0xff8a3a);
const HIT_RED: Color = new Color(0xff6040);

function castingPalm(rig: RigInstance | undefined): Vector3 | null {
  const socket = rig?.def.sockets['hand_l'];
  if (rig === undefined || socket === undefined || !rig.root.visible) return null;
  const palm: Object3D | undefined = rig.model.getObjectByName(socket.bone);
  return palm?.localToWorld(new Vector3(...socket.position)) ?? null;
}

function stillPose(actor: ActorState): ActorPose {
  return { pos: actor.pos, facing: actor.facing, motion: 'still', gait: 0, knockTime: 0, busy: false, held: false, beat: null, deadTime: 0 };
}

export function createActors(scene: Scene, library: CharacterLibrary, world: World, feather: boolean, sight: Sight = SEES_ALL, particles: ParticleSystem | null = null, pacer: FramePacer = browserPacer(), compileGear: GearCompiler | null = null, warmBodies: BodyWarmer | null = null, blades: BladeSwings | null = null): Actors {
  const content: Content = world.content;
  const bodyShadows: ContactShadowPool = createContactShadowPool(scene);
  const motion: MotionWatch = watchMotion();
  const dressedHero: HeroDresser = createHeroDresser(content, library, feather);
  const heroView = (loaded: LoadedRig, hero: PlayerState): HeroCombatView => {
    const view: ActorView = createActorView(dressedHero(loaded, hero, hero.equipped, 'together'), HERO.size, hero.facing, undefined, undefined, true, 0, bodyShadows);
    scene.add(view.rig.root);
    return withHeroCombat(view, scene, particles, blades);
  };
  const playerRig: LoadedRig | undefined = loadedHeroRig(content, library, world.player);
  if (playerRig === undefined) throw new Error(`Player rig "${heroRig(content, world.player.hero)}" was not loaded`);
  let playerView: HeroCombatView = heroView(playerRig, world.player);
  let playerAppearance: PlayerState['appearance'] = world.player.appearance;
  const gear: GearReady | null = compileGear === null ? null : heroGearReady({ scene, content, library, hero: (): PlayerState => world.player, rig: (): RigInstance => playerView.rig, dressed: dressedHero, compile: compileGear });
  const gearOf = (hero: PlayerState): Equipment => gear?.shown() ?? hero.equipped;
  const wornWatch: WornWatch = createWornWatch(world.player.equipped);
  const rivals: HeroViews<HeroCombatView> = createHeroViews((hero: PlayerState): HeroCombatView | null => {
    const loaded: LoadedRig | undefined = loadedHeroRig(content, library, hero);
    return loaded === undefined || !heroClothesReady(content, library, loaded, hero) ? null : heroView(loaded, hero);
  });
  rivals.each(world, (): void => undefined);
  const tints: MonsterTints = createMonsterTints();
  const strikes: StrikeHolds = strikeHolds();
  const countLook: CountLook = createCountLook(scene);
  const presenceLook: PresenceLook = createPresenceLook(scene);
  const rankLook: RankLookView = createRankLook();
  const standChosen = (current: World): void => {
    const loaded: LoadedRig | undefined = loadedHeroRig(content, library, current.player);
    if (loaded === undefined || (playerView.rig.def.id === loaded.def.id && playerAppearance === current.player.appearance)) return;
    if (!heroClothesReady(content, library, loaded, current.player)) return;
    playerView.dispose();
    playerView = heroView(loaded, current.player);
    playerAppearance = current.player.appearance;
    gear?.wear(current.player.equipped);
  };
  const dressHero = (current: World): void => {
    standChosen(current);
    holdEquipped(content, playerView.rig, gearOf(current.player));
    dressRig(content, playerView.rig, heroBase(content, playerView.rig.def.id, current.player.appearance), gearOf(current.player));
    rivals.each(current, (hero: PlayerState, view: HeroCombatView): void => {
      holdEquipped(content, view.rig, hero.equipped);
      dressRig(content, view.rig, heroBase(content, view.rig.def.id, hero.appearance), hero.equipped);
    });
  };
  const librarySize = (): number => library.rigs.size + library.wearables.size + library.attachments.size;
  let dressedWith: number = librarySize();
  const accents = createMonsterAccents();
  const innerLights: InnerLights = createInnerLights();
  const notices: NoticeBeats = createNoticeBeats();
  const kneelers: Kneelers = createKneelers();
  const heroReturn: HeroReturn = createHeroReturn();
  const npcs: NpcBodies = createNpcBodies(scene, library, content, feather, bodyShadows);
  const minionViews: MinionViews = createMinionViews(scene, library, content, feather, pacer, warmBodies, bodyShadows);
  let shownZone: World['zone'] | null = null;
  let raiseRound: number = 0;

  const guard: ActorGuard = createActorGuard(warnInConsole);
  const roster: MonsterRoster = createMonsterRoster(scene, library, content, feather, pacer, {
    heroRigId: (): string => playerView.rig.def.id,
    unloaded: (def: MonsterDef, rig: LoadedRig): string[] => unloadedPieces(content, library, def, rig),
    stillMissing: (monsterId: number, defId: string, pieces: string): void => guard.missing(monsterId, defId, pieces),
  }, bodyShadows);
  const range: MonsterRange = createMonsterRange(roster, sight, tints);
  const remains: BodyRemains<MonsterEntry> = createBodyRemains<MonsterEntry>(roster.retire);
  const leaving: LeavingEchoes = createLeavingEchoes(roster.retire, particles);

  const viewOf = (actorId: number): ActorView | null => {
    if (actorId === world.player.id) return playerView;
    return rivals.view(actorId) ?? roster.get(actorId)?.view ?? npcs.view(actorId) ?? null;
  };
  const fell = (actorId: number, current: World): void => {
    const fallen: MonsterState | undefined = current.monsters.find((candidate: MonsterState): boolean => candidate.id === actorId);
    const view: ActorView | null = viewOf(actorId);
    if (fallen?.yielded === true && view !== null) standDown(view);
    else view?.die(fallen !== undefined);
    roster.get(actorId)?.swap?.old.die(fallen !== undefined);
  };

  const heroGhost: GhostStandIn = createGhostStandIn();
  return {
    emote: (once: AnimationClip | null, hold: AnimationClip | null): void => playerView.gesture(once, hold, false),
    hero: (): Object3D => playerView.rig.root,
    fitGear: (equipped: Equipment, compile: GearCompiler): Promise<boolean> => gear?.fitAhead(equipped, (root: Object3D, live: () => boolean): Promise<void> => compile(root, playerView.rig.root, live)) ?? Promise.resolve(false),
    async prepareHero(current: World): Promise<void> {
      dressHero(current);
      if (warmBodies !== null) await warmBodies([playerView.rig.root]);
    },
    async prepareZone(current: World): Promise<Object3D[]> {
      dressHero(current);
      const round: number = raiseRound;
      const zone: ZoneDef = current.zone;
      const live = (): boolean => round === raiseRound && current.zone === zone;
      await workPaced(current.npcs, (npc: NpcState): void => {
        npcs.prepare(npc)?.rig.root.position.set(npc.pos.x, standHeight(zone, content.props, npc.pos.x, npc.pos.z), npc.pos.z);
      }, pacer, 0, null, live);
      if (!live()) return [];
      const awaited: readonly Object3D[] = npcs.expect(awaitedPeople(current));
      const company: readonly Object3D[] = await minionViews.prepare(current);
      const echoes: readonly Object3D[] = live() ? await roster.prepareEchoes(current) : [];
      await stepPaced(joinWaiting(), pacer, PACED_WORK.frameBudgetMs, live);
      return live() ? [...awaited, ...company, ...echoes] : [];
    },
    standIns(zone: ZoneDef): Object3D[] {
      return [...roster.standIns(zone), heroGhost.of(playerView.rig.root)];
    },
    raiseAhead: (current: World, zone: ZoneDef, ahead: FramePacer): Promise<readonly Object3D[]> => raiseBodiesAhead(current, zone, { npcs, roster }, ahead),
    raise(current: World, characters?: Promise<unknown>): Promise<void> {
      const round: number = raiseRound;
      shownZone = null;
      return raiseRoster(current, library, roster, pacer, (): boolean => round === raiseRound, (): boolean => shownZone === current.zone, characters);
    },
    takeWorn: (current: World): readonly WornPiece[] => wornWatch.step(current.player.equipped, gearOf(current.player), current.setAside),
    lightBody: (color: Color, strength: number): void => playerView.hit(color, strength, false),
    refreshWear(current: World): void {
      dressHero(current);
    },
    boundsOf(actorId: number, out: Box3): boolean {
      const view: ActorView | null = viewOf(actorId);
      if (view === null || !view.rig.root.visible) return false;
      view.bounds(out);
      return !out.isEmpty();
    },
    bladeImpact: bladeImpact((id: number): RigInstance | undefined => viewOf(id)?.rig),
    castPalm: (actorId: number): Vector3 | null => castingPalm(viewOf(actorId)?.rig),
    heightOf(actorId: number): number {
      return viewOf(actorId)?.height ?? ACTORS.defaultHeight;
    },
    headRiseOf(actorId: number, dt: number): number {
      return viewOf(actorId)?.headRise(dt) ?? ACTORS.defaultHeight;
    },
    sync(dt: number, current: World, hoveredId: number | null, fxWorld: World = current): void {
      roster.buildSpares();
      const floorAt = (x: number, z: number): number => standHeight(current.zone, current.content.props, x, z);
      for (const id of strikes.step(dt)) fell(id, current);
      for (const { monster, from } of notices.step(dt, current)) {
        accents.rouse(monster);
        if (!motion.reduced) roster.get(monster.id)?.view.startle(from);
      }
      sight.refresh();
      const sameZone: boolean = shownZone === current.zone;
      const settingUp: boolean = !sameZone || dt <= 0;
      range.begin(current, sameZone);
      shownZone = current.zone;
      const seen = (view: ActorView, x: number, floor: number, z: number): boolean => sight.sees(x, floor + view.height / 2, z, view.height);
      const draw = (view: ActorView, x: number, floor: number, z: number): void => {
        setOffView(view.rig.root, !drawnBy(sight, x, floor, z, view.height));
      };
      minionViews.sync(dt, fxWorld, { floorAt, seen, draw, sharedStride: !motion.reduced });
      standChosen(current);
      countLook.update(dt, current);
      presenceLook.update(dt, current);
      rankLook.update(dt, current);
      innerLights.step(dt);
      if (librarySize() !== dressedWith) {
        dressedWith = librarySize();
        dressHero(current);
      }
      if (gear?.step(dt, current.player.equipped) === true) dressHero(current);
      holdEquipped(content, playerView.rig, gearOf(current.player));
      playerView.wake(current.wake === null ? heroReturn.poseOf(current.player, dt) : wakePose(wakeStage(current.wake.plan, current.wake.elapsed), current.wake.elapsed));
      playerView.combat(dt, current.time, current.player);
      playerView.sync(dt * strikes.rate(current.player.id), poseOf(current.player, null), { rise: 1, floor: floorAt(current.player.pos.x, current.player.pos.z), turnRate: ACTOR.turnRate, seen: true, look: rollThreat(current.player, current.monsters, current.heroes), swordRange: swordRange(current, current.player), runningLean: !motion.reduced && current.player.action === null, reducePhysiqueMotion: motion.reduced });
      rivals.each(current, (hero: PlayerState, view: HeroCombatView): void => {
        holdEquipped(content, view.rig, hero.equipped);
        const floor: number = floorAt(hero.pos.x, hero.pos.z);
        draw(view, hero.pos.x, floor, hero.pos.z);
        view.setHover(hero.id === hoveredId);
        view.combat(dt, current.time, hero);
        view.sync(dt * strikes.rate(hero.id), poseOf(hero, null), { rise: 1, floor, turnRate: ACTOR.turnRate, seen: seen(view, hero.pos.x, floor, hero.pos.z), look: rollThreat(hero, current.monsters, current.heroes), swordRange: swordRange(current, hero), runningLean: !motion.reduced && hero.action === null, reducePhysiqueMotion: motion.reduced });
      });
      rivals.sweep(current);
      for (const monster of current.monsters) {
        const floor: number = floorAt(monster.pos.x, monster.pos.z);
        const found: MonsterEntry | null = range.entryFor(current, monster, settingUp, floor);
        if (found === null) continue;
        const entry: MonsterEntry = roster.rebuilt(monster, found, current.time);
        remains.see(monster);
        const turning: number = 1 - monster.spawnTime / entry.spawnTime;
        if (entry.echo !== null) {
          entry.echo.ghost.tint.value.copy(entry.echo.from).lerp(entry.echo.to, turning);
          entry.echo.ghost.rim.value = 1 + (1 - turning) * ACTORS.turnRim;
          leaving.burn(current, monster, entry.view, entry.echo.ghost, motion.reduced ? 0 : dt);
        }
        tints.shade(current, monster, entry.view.rig, dt, entry.view.height);
        if (entry.echo === null) {
          accents.show(monster, entry.view.rig, rankLook.rimOf(monster.id), dt);
          innerLights.show(monster, entry.view.rig, dt);
        }
        entry.view.setHover(monster.id === hoveredId);
        draw(entry.view, monster.pos.x, floor, monster.pos.z);
        if (monster.alive) guard.keep(monster.id, entry.view.rig.root, scene, monster.def.id);
        const pose: ActorPose = monster.yielded ? stillPose(monster) : poseOf(monster, unisonOf(current, monster) === null ? null : current.time);
        const placed: SyncOptions = { wallDt: dt, monsterTurn: true, look: huntedAt(current, monster), sharedStride: !motion.reduced && monster.alive && !monster.yielded && monster.spawnTime <= 0, reducePhysiqueMotion: motion.reduced, rise: entry.echo === null && !entry.placed ? turning : 1, floor, turnRate: ACTOR.turnRate, seen: seen(entry.view, monster.pos.x, floor, monster.pos.z), sink: entry.view.rig.def.lift > 0 ? 0 : tints.sink(current, monster, entry.view.height, dt) };
        const held: number = dt * strikes.rate(monster.id);
        entry.view.wake(entry.echo !== null || !entry.placed || entry.view.rig.def.kneels !== true ? null : kneelers.poseOf(current, monster, dt));
        entry.view.sync(held, pose, placed);
        if (placed.seen && !motion.reduced && monster.def.gear.length > 0) blades?.monsters.show(monster, entry.view.rig);
        if (entry.echo !== null) stirStorm(entry.echo.ghost.storm, dt, stormRise(turning), { x: monster.pos.x, y: floor, z: monster.pos.z, height: entry.view.height, alive: monster.alive });
        const landing: Landing | null = particles === null ? null : entry.view.landed();
        if (particles !== null && landing !== null) raiseFallDust(particles, landing);
        if (entry.swap !== null) {
          const mix: SwapMix = stepSwap(entry.swap, dt);
          const gone: number = entry.echo === null ? 0 : echoGone(current, monster);
          showBody(entry.view, entry.echo, mix.incoming, gone);
          showBody(entry.swap.old, entry.echo, mix.outgoing, gone);
          entry.swap.old.sync(held, pose, placed);
          if (mix.done) {
            entry.swap.old.dispose();
            entry.swap = null;
          }
        }
        if (!entry.checked && readyToInspect({ checked: entry.checked, alive: monster.alive, swapping: entry.swap !== null, fadingOut: entry.echo !== null && echoGone(current, monster) !== 0 })) {
          entry.checked = true;
          if (!guard.inspect(monster.id, entry.view.rig.root, monster.def.id)) {
            entry.view.rig.setGear([]);
            entry.view.rig.setWear([], []);
          }
        }
      }
      blades?.monsters.finish(dt);
      leaving.step(dt);
      remains.step(dt, { turnRate: ACTOR.turnRate, floorAt, draw, seen });
      npcs.sync(dt, current.npcs, { sharedStride: !motion.reduced, fadesIn: !settingUp, sameZone, hoveredId, floorAt, draw, seen });
    },
    handle(events: readonly WorldEvent[], current: World): void {
      const guarded: Set<number> = new Set<number>();
      countLook.handle(events);
      strikes.handle(events, current);
      notices.handle(events, current);
      minionViews.handle(events);
      for (const event of events) {
        switch (event.type) {
          case 'skill_start':
            if (event.skill.press?.type === 'travel') viewOf(event.actorId)?.standDown();
            else viewOf(event.actorId)?.startAction(event.skill.animation, event.windup, event.recovery, (roster.get(event.actorId) ?? null) !== null);
            break;
          case 'skill_interrupt':
            viewOf(event.actorId)?.interrupt();
            break;
          case 'soak':
            tints.soak(event.targetId, event.duration);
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
            const struckMonster: MonsterState | undefined = isPlayer ? undefined : current.monsters.find((candidate: MonsterState): boolean => candidate.id === event.targetId);
            const pushed: HeroPush | null = hero !== null && !event.burn && !event.shoveGraced && !event.killed && hero.action === null ? pushOnHero(hero, event.skill.knockback, event.direction) : null;
            const stagger: boolean = hero !== null ? hero.action === null && (!hero.moving || (pushed !== null && pushed.reaction !== 'none')) : event.staggered === true;
            const struck: HeroPush | null = stagger ? pushed : null;
            const reeled: boolean = struck?.reaction === 'reel' && struck.side !== null && (view.startAction(reelAnimation(struck.side), 0, ACTORS.reelTime) || view.startAction(HERO_PUSH.reelAnimation, 0, ACTORS.reelTime));
            const blow: Blow | null = event.burn || motion.reduced || guarded.has(event.targetId) ? null
              : hero !== null ? heroImpact(event, hero.maxLife, reeled || hero.action !== null || event.shoveGraced)
              : struckMonster === undefined ? null : blowOn(current, struckMonster, event);
            const flash: number = struckMonster === undefined ? ACTORS.monsterFlash : impactFlash(event, struckMonster.maxLife, guarded.has(event.targetId));
            for (const body of [view, roster.get(event.targetId)?.swap?.old]) {
              if (event.burn) body?.hit(HIT_BURN, ACTORS.burnFlash, false);
              else body?.hit(isPlayer ? HIT_RED : HIT_STEEL, isPlayer ? ACTORS.playerFlash : flash, stagger && !reeled && !event.killed && !guarded.has(event.targetId), blow);
            }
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
            if (event.hero === current.player.id && current.zone.duel === null) heroReturn.begin();
            break;
          case 'character_changed':
            dressHero(current);
            break;
          case 'monster_remove': {
            const entry: MonsterEntry | undefined = roster.get(event.monsterId);
            guard.forget(event.monsterId);
            tints.forget(event.monsterId);
            strikes.forget(event.monsterId);
            if (entry !== undefined) {
              if (remains.lay(entry, entry.view, event.monsterId, entry.echo === null && entry.swap === null, events)) roster.release(event.monsterId);
              else if (entry.echo === null) roster.retire(entry);
              else leaving.add(entry, entry.echo.ghost);
              roster.release(event.monsterId);
            }
            break;
          }
          case 'zone_changed':
            gear?.relight();
            blades?.monsters.clear();
            roster.forgetSpares();
            raiseRound += 1;
            playerView.clearCombat();
            rivals.each(current, (_hero: PlayerState, view: HeroCombatView): void => view.clearCombat());
            strikes.clear();
            notices.clear();
            tints.clear();
            roster.retireAll();
            leaving.retireAll();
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
          case 'stood_again':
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
          case 'run_set': case 'descent_warden': case 'run_ended':
          case 'stair_opened': case 'hoard_lost': case 'hoard_won':
          case 'path_marked':
          case 'powers_changed':
            break;
        }
      }
    },
  };
}
