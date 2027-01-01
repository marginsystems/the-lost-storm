import type { AnimationClip, Scene } from 'three';
import { Color, Vector2 } from 'three';
import type { Content } from '../../sim/content/types.ts';
import type { PlayerState, World } from '../../sim/world/types.ts';
import { warnInConsole } from '../backend/console-log.ts';
import type { LiveEvent } from '../backend/live.ts';
import type { LiveAct, LiveMove, LivePlayer, Worn } from '../backend/live-protocol.ts';
import type { SupporterCrest } from '../hideout/supporter-crest.ts';
import { setOffView } from './actor-guard.ts';
import type { ActorPose, ActorView } from './actor-view.ts';
import { ACTOR, createActorView } from './actor-view.ts';
import type { CharacterLibrary, LoadedRig } from './character-loader.ts';
import { instantiateRig } from './character-loader.ts';
import type { VisitorFade } from './ghost-material.ts';
import { createContactShadowPool, type ContactShadowPool } from './contact-shadow.ts';
import { createWayfarerBlink } from './wayfarer-blink.ts';
import type { Blink } from './wayfarer-blink.ts';
import type { IsoCamera } from './iso-camera.ts';
import type { Track, TrackPose, TrackSample } from './other-track.ts';
import { createTrack, fadeToward, placeTrack, pushSample, stepTrack, trackTime } from './other-track.ts';
import type { Sight } from './sight.ts';
import type { ElementSize } from './element-size.ts';
import { watchSize } from './element-size.ts';
import { keepTagInView } from './label-edge.ts';
import { HEAD_TOP } from './head-top.ts';
import type { WorldTag } from './world-tag.ts';
import type { MapCharacter } from '../minimap/marks.ts';
import { cullCrowdSkins } from './skin-sight.ts';
import { drawnBy, SEES_ALL } from './sight.ts';
import type { GestureClips } from './gesture-clips.ts';
import type { ClipTimes, GestureCue, GestureState } from './other-gesture.ts';
import { createGestureState, gestureNeeds, holdsPlace, placeAct, plantedBy, queueAct, shownPose, stepGesture } from './other-gesture.ts';
import type { ActionCue, OtherActionState, SteppedOtherAction } from './other-action.ts';
import { actionCueOf, createOtherActionState, queueOtherFx, resetOtherAction, stepOtherAction } from './other-action.ts';
import type { OtherFx } from './other-fx.ts';
import type { ParticleSystem } from './particles.ts';
import type { ShadeMotion } from './shadow-shade.ts';
import { stepShade } from './shadow-shade.ts';
import { spinStyleFrom } from './spin-style.ts';
import type { SpinPose, SpinView } from './spin-view.ts';
import { createSpinBlade, type SpinBlade } from './spin-blade.ts';
import { createSpinView } from './spin-view.ts';
import { PLATE_LABEL, createPlateLabel, renamePlate } from './others-label.ts';
import { RIG_REQUESTS, createRigRequests } from './others-rigs.ts';
import type { Dressed, LoadNeeds } from './others-rigs.ts';
import type { BodyPreparer, VisitorBodies } from './visitor-bodies.ts';
import { createVisitorBodies } from './visitor-bodies.ts';

export const OTHERS = {
  hiddenBelow: 0.01,
  ...PLATE_LABEL,
  ...RIG_REQUESTS,
  litClass: 'lit',
  pickWidth: 0.42,
  pickMinWidth: 18,
  pickPadding: 4,
  pickableFrom: 0.5,
} as const;

export interface ScreenPoint {
  readonly x: number;
  readonly y: number;
}

export interface ScreenAnchor {
  readonly x: number;
  readonly top: number;
  readonly bottom: number;
}

export interface OtherHead {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface OtherTarget {
  readonly id: string;
  readonly name: string;
  readonly username: string | null;
}

interface PickBox {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  depth: number;
}

export type { LoadNeeds };

export type FloorAt = (x: number, z: number) => number;

export interface OthersOptions {
  readonly scene: Scene;
  readonly library: CharacterLibrary;
  readonly content: Content;
  readonly feather: boolean;
  readonly camera: IsoCamera;
  readonly labels: HTMLElement;
  readonly load: LoadNeeds;
  readonly prepare?: BodyPreparer;
  readonly clock: () => number;
  readonly sight?: Sight;
  readonly gestures?: GestureClips;
  readonly fx?: OtherFx;
  readonly particles?: ParticleSystem;
  readonly reducedMotion?: () => boolean;
}

export interface Others {
  handle(event: LiveEvent): void;
  update(dt: number, floorAt: FloorAt, world?: World): void;
  clear(): void;
  present(): readonly string[];
  performing(id: string): LiveAct | null;
  playerAt(point: ScreenPoint): string | null;
  light(id: string | null): void;
  target(id: string): OtherTarget | null;
  named(name: string): OtherTarget | null;
  resident(name: string): boolean;
  residents(): readonly MapCharacter[];
  anchorOf(id: string): ScreenAnchor | null;
  groundOf(id: string): { readonly x: number; readonly z: number } | null;
  headOf(id: string): OtherHead | null;
  residentId(name: string): string | null;
  residentNamed(id: string): string | null;
  holderOf(id: string): HTMLElement | null;
  tags(): readonly WorldTag[];
}

interface OtherTag {
  readonly element: HTMLElement;
  x: number;
  y: number;
  z: number;
  shown: boolean;
}

interface Fade {
  value: number;
  target: number;
}

interface Figure {
  blade?: SpinBlade;
  readonly blink: Blink | null;
  readonly view: ActorView;
  readonly ghost: VisitorFade;
  readonly key: string;
  readonly presence: Fade;
  readonly loaded: LoadedRig;
  cued: number;
  actionCued: number;
  bare: boolean;
}

interface Other {
  readonly id: string;
  readonly track: Track;
  readonly label: HTMLDivElement;
  readonly holder: HTMLDivElement;
  readonly crest: SupporterCrest;
  name: HTMLElement;
  called: string;
  username: string | null;
  resident: boolean;
  readonly shown: Fade;
  readonly box: PickBox;
  pickable: boolean;
  readonly anchor: Vector2;
  feet: number;
  ground: { readonly x: number; readonly z: number } | null;
  readonly old: Figure[];
  hero: string | null;
  worn: Worn;
  here: boolean;
  figure: Figure | null;
  plate: ElementSize | null;
  readonly gesture: GestureState;
  readonly action: OtherActionState;
  readonly shade: ShadeMotion;
  readonly shadeColor: Color;
  spin: SpinView | null;
  spinIdle: number;
  readonly tag: OtherTag;
}

const NO_SPIN: SpinPose = { animation: null, turn: 0, lean: 0, leanAt: 0, cycle: null, clips: null };

function stopSpin(other: Other): void {
  if (other.spin === null) return;
  other.figure?.view.spin(NO_SPIN);
  other.figure?.blade?.dispose();
  if (other.figure !== null) delete other.figure.blade;
  for (const figure of other.old) figure.view.spin(NO_SPIN);
  other.spin.dispose();
  other.spin = null;
  other.spinIdle = 0;
}

function poseFrom(pose: TrackPose, acted: SteppedOtherAction | null): ActorPose {
  return {
    ...(acted?.flightTime === undefined ? {} : { flightTime: acted.flightTime }),
    pos: { x: pose.x, z: pose.z },
    facing: acted === null ? pose.facing : acted.facing,
    motion: acted === null ? (pose.moving ? 'stride' : 'still') : acted.motion,
    gait: pose.speed,
    knockTime: 0,
    busy: acted?.busy ?? false,
    held: false,
    beat: null,
    deadTime: 0,
  };
}

function applyCue(view: ActorView, cue: ActionCue): void {
  if (cue.kind === 'start') view.startAction(cue.animation, cue.windup, cue.recovery);
  else if (cue.kind === 'stand_down') view.standDown();
  else view.interrupt();
}

function spinStyleSearch(): string {
  return typeof window === 'undefined' ? '' : window.location.search;
}

function disposeFigure(figure: Figure): void {
  figure.blade?.dispose();
  figure.blink?.dispose();
  figure.view.dispose();
}

export function createOthers(options: OthersOptions): Others {
  const { content, library, scene, camera } = options;
  const sight: Sight = options.sight ?? SEES_ALL;
  const others: Map<string, Other> = new Map<string, Other>();
  const point: Vector2 = new Vector2();
  const foot: Vector2 = new Vector2();
  let lit: string | null = null;
  let lastWorld: World | null = null;
  let frame: number = 0;
  const screen: ElementSize = watchSize(options.labels);
  const plateOf = (other: Other): ElementSize => {
    if (other.plate !== null) return other.plate;
    const plate: Element | null = other.holder.lastElementChild;
    const measured: ElementSize = plate instanceof HTMLElement ? { width: plate.offsetWidth, height: plate.offsetHeight } : { width: 0, height: 0 };
    if (measured.width > 0) other.plate = measured;
    return measured;
  };

  let shadows: ContactShadowPool | null = null;
  const makeFigure = (other: Other, dressed: Dressed, loaded: LoadedRig): Figure => {
    const ghost: VisitorFade = { visitor: true, dissolve: { value: 1 } };
    shadows ??= createContactShadowPool(scene);
    const view: ActorView = createActorView(instantiateRig(loaded, library, { hero: content, tint: content.player.tint, glow: content.player.color, ghost, feather: options.feather, bystander: true }, 'together'), 1, 0, ACTOR.friendlyHover, undefined, !other.resident, 0, shadows);
    view.rig.setGear(dressed.look.held);
    view.rig.setWear(dressed.look.wearables, dressed.look.hidden);
    cullCrowdSkins(view.rig.root);
    view.setShadowOpacity(0);
    const blink: Blink | null = other.resident && other.called === 'Wayfarer' ? createWayfarerBlink(view.rig.root) : null;
    return { view, ghost, blink, key: dressed.key, presence: { value: 0, target: 1 }, loaded, cued: -1, actionCued: 0, bare: true };
  };

  const bodies: VisitorBodies<Other, Figure> = createVisitorBodies<Other, LoadedRig, Figure>({
    content,
    rigs: createRigRequests({ content, library, load: options.load, clock: options.clock }),
    rigLoaded: (rig: string): boolean => library.rigs.has(rig),
    make: makeFigure,
    discard: disposeFigure,
    prepare: options.prepare ?? null,
    warn: warnInConsole,
  });

  const redress = (other: Other, facing: number): void => {
    const made: Figure | null = bodies.next(other, other.figure?.key ?? null, frame);
    if (made === null) return;
    made.view.face(facing);
    scene.add(made.view.rig.root);
    if (other.figure !== null) {
      other.figure.blade?.dispose();
      delete other.figure.blade;
      other.figure.presence.target = 0;
      other.old.push(other.figure);
    }
    other.figure = made;
  };

  const arrive = (player: LivePlayer): void => {
    const sample: TrackSample = { at: options.clock(), x: player.x, z: player.z, facing: player.facing };
    const known: Other | undefined = others.get(player.id);
    if (known !== undefined) {
      known.here = true;
      known.hero = player.hero;
      known.worn = player.worn;
      known.username = player.username;
      known.resident = player.resident === true;
      known.label.classList.toggle(OTHERS.residentClass, known.resident);
      renamePlate(known, player.name);
      known.crest.show(player.supporter ?? null);
      placeAct(known.gesture, player.act ?? null);
      known.shown.target = 1;
      if (known.figure !== null) known.figure.presence.target = 1;
      return;
    }
    const { label, holder, name, crest } = createPlateLabel(options.labels, player.name, player.resident === true, player.supporter ?? null);
    others.set(player.id, { id: player.id, track: createTrack(sample), label, holder, crest, name, called: player.name, username: player.username, resident: player.resident === true, shown: { value: 0, target: 1 }, box: { minX: 0, minY: 0, maxX: 0, maxY: 0, depth: 0 }, pickable: false, anchor: new Vector2(), feet: 0, ground: null, old: [], hero: player.hero, worn: player.worn, here: true, figure: null, plate: null, gesture: createGestureState(), action: createOtherActionState(), shade: { value: 0, speed: 0 }, shadeColor: new Color(), spin: null, spinIdle: 0, tag: { element: label, x: 0, y: 0, z: 0, shown: false } });
    const added: Other | undefined = others.get(player.id);
    if (added !== undefined) placeAct(added.gesture, player.act ?? null);
  };

  const depart = (other: Other): void => {
    other.here = false;
    other.pickable = false;
    other.shown.target = 0;
    resetOtherAction(other.action);
    stopSpin(other);
    bodies.leave(other.id);
    options.fx?.forget(other.id, lastWorld);
    if (other.figure !== null) other.figure.presence.target = 0;
  };

  const move = (step: LiveMove, arrival: number): void => {
    const other: Other | undefined = others.get(step.id);
    if (other === undefined || !other.here) return;
    const at: number = trackTime(other.track, arrival, step.placedAt);
    pushSample(other.track, { at, x: step.x, z: step.z, facing: step.facing });
    queueAct(other.gesture, at, step.act ?? null);
  };

  const cueFigure = (figure: Figure, cue: GestureCue): void => {
    const gestures: GestureClips | undefined = options.gestures;
    if (figure.cued === cue.serial || gestures === undefined) return;
    const once: AnimationClip | null = cue.once === null || figure.bare ? null : gestures.clip(figure.loaded, cue.once);
    const hold: AnimationClip | null = cue.hold === null ? null : gestures.clip(figure.loaded, cue.hold);
    if ((cue.hold !== null && hold === null) || (!figure.bare && cue.once !== null && once === null)) return;
    figure.view.gesture(once, hold, false);
    figure.cued = cue.serial;
    figure.bare = false;
  };

  const gesture = (other: Other, at: number, dt: number, pose: TrackPose): TrackPose => {
    const loaded: LoadedRig | null = other.figure?.loaded ?? null;
    const gestures: GestureClips | undefined = options.gestures;
    const times: ClipTimes = (name: string): number | null => (loaded === null || gestures === undefined ? null : (gestures.clip(loaded, name)?.duration ?? null));
    if (loaded !== null && gestureNeeds(other.gesture)) gestures?.want(loaded);
    stepGesture(other.gesture, at, dt, pose, pose.moving, times);
    if (other.figure !== null) {
      cueFigure(other.figure, other.gesture.cue);
      other.figure.view.rig.setPlanted(plantedBy(other.gesture));
    }
    return shownPose(other.gesture, pose);
  };

  const shownTarget = (id: string): Other | null => {
    const other: Other | undefined = others.get(id);
    return other === undefined || !other.here ? null : other;
  };

  const forget = (other: Other): void => {
    if (lit === other.id) lit = null;
    resetOtherAction(other.action);
    stopSpin(other);
    bodies.leave(other.id);
    options.fx?.forget(other.id, lastWorld);
    if (other.figure !== null) disposeFigure(other.figure);
    for (const figure of other.old.splice(0, other.old.length)) disposeFigure(figure);
    other.label.remove();
    others.delete(other.id);
    if (others.size === 0) {
      shadows?.dispose();
      shadows = null;
    }
  };

  return {
    handle(event: LiveEvent): void {
      switch (event.type) {
        case 'present': {
          const ids: ReadonlySet<string> = new Set<string>(event.players.map((player: LivePlayer): string => player.id));
          for (const other of others.values()) if (!ids.has(other.id)) depart(other);
          for (const player of event.players) {
            arrive(player);
            const other: Other | undefined = others.get(player.id);
            if (other !== undefined) placeTrack(other.track, { at: options.clock(), x: player.x, z: player.z, facing: player.facing });
          }
          return;
        }
        case 'joined': {
          arrive(event.player);
          const other: Other | undefined = others.get(event.player.id);
          if (other !== undefined) placeTrack(other.track, { at: options.clock(), x: event.player.x, z: event.player.z, facing: event.player.facing });
          return;
        }
        case 'left': {
          const other: Other | undefined = others.get(event.id);
          if (other !== undefined) depart(other);
          return;
        }
        case 'look': {
          const other: Other | undefined = others.get(event.id);
          if (other === undefined) return;
          other.hero = event.hero;
          other.worn = event.worn;
          other.crest.show(event.supporter ?? null);
          if (event.name !== null) renamePlate(other, event.name);
          return;
        }
        case 'moves':
          for (const step of event.moves) move(step, event.at);
          return;
        case 'fx': {
          const other: Other | undefined = others.get(event.frame.from);
          if (other === undefined || !other.here || other.resident) return;
          const at: number = trackTime(other.track, event.at, event.frame.at);
          const payload = event.frame.fx;
          if (payload.kind === 'blink') pushSample(other.track, { at, x: payload.toX, z: payload.toZ, facing: payload.facing, snap: true });
          else if (payload.kind === 'portal') pushSample(other.track, { at, x: payload.x, z: payload.z, facing: other.track.samples.at(-1)?.facing ?? 0, snap: true });
          queueOtherFx(other.action, at, event.at, payload);
          return;
        }
        case 'gone':
        case 'away':
          for (const other of others.values()) depart(other);
          return;
        case 'welcome':
        case 'supporter':
        case 'said':
        case 'whisper':
        case 'unsent':
        case 'refused':
        case 'thinking':
        case 'friends':
        case 'trade':
        case 'auction_sold':
        case 'party':
        case 'copy':
        case 'voice':
        case 'teleport':
        case 'drops':
        case 'release':
        case 'update_notice':
          return;
      }
    },
    update(dt: number, floorAt: FloorAt, world?: World): void {
      frame += 1;
      lastWorld = world ?? null;
      sight.refresh();
      const now: number = options.clock();
      const reduced: boolean = options.reducedMotion?.() ?? false;
      const show = (other: Other, figure: Figure, pose: TrackPose, acted: SteppedOtherAction | null, floor: number): number => {
        figure.presence.value = fadeToward(figure.presence.value, figure.presence.target, dt);
        const presence: number = figure.presence.value;
        figure.ghost.dissolve.value = 1 - presence;
        figure.view.setShadowOpacity(presence);
        figure.blink?.update(now);
        setOffView(figure.view.rig.root, presence <= OTHERS.hiddenBelow || !drawnBy(sight, pose.x, floor, pose.z, figure.view.height));
        if (!other.resident) figure.view.rig.setShade(other.shadeColor, other.shade.value, true, 0);
        const seen: boolean = sight.sees(pose.x, floor + figure.view.height / 2, pose.z, figure.view.height);
        figure.view.sync(dt, poseFrom(pose, acted), {
          rise: 1,
          floor,
          turnRate: other.resident ? ACTOR.npcTurnRate : ACTOR.turnRate,
          seen,
          runningLean: !other.resident && !reduced && acted?.action === null,
          reducePhysiqueMotion: reduced,
        });
        figure.blade?.step(dt, seen && !reduced && other.here);
        return presence;
      };
      for (const other of others.values()) {
        const tracked: TrackPose | null = stepTrack(other.track, dt, holdsPlace(other.gesture));
        if (tracked === null) continue;
        if (other.here) redress(other, tracked.facing);
        const tail: TrackSample | undefined = other.track.samples.at(-1);
        const idle: boolean = tail === undefined || (other.track.head >= tail.at && other.track.wait <= 0);
        const acted: SteppedOtherAction | null = other.resident ? null : stepOtherAction(other.action, content, dt, other.track.head, idle, now, tracked);
        const pose: TrackPose = acted?.action !== null && acted !== null ? tracked : gesture(other, other.track.head, dt, tracked);
        const remoteHero: PlayerState | null =
          world !== undefined && options.fx !== undefined && acted !== null && other.here
            ? options.fx.syncPose(other.id, { hero: other.hero, x: pose.x, z: pose.z, facing: acted.facing, moving: pose.moving, speed: pose.speed, action: acted.action, charging: acted.charging }, world)
            : null;
        if (world !== undefined && options.fx !== undefined && acted !== null && other.here) {
          for (const fx of acted.due) options.fx.apply(other.id, fx, world);
        }
        if (other.figure !== null && acted !== null) {
          if (acted.cues.length > 0) {
            for (const cue of acted.cues) applyCue(other.figure.view, cue);
            other.figure.actionCued = other.action.serial;
          } else if (other.figure.actionCued !== other.action.serial) {
            const replay: ActionCue | null = actionCueOf(other.action);
            if (replay !== null) applyCue(other.figure.view, replay);
            other.figure.actionCued = other.action.serial;
          }
          if (acted.spinning && remoteHero !== null) {
            other.spin ??= createSpinView(scene, options.particles ?? null, spinStyleFrom(spinStyleSearch()));
            other.figure.blade ??= createSpinBlade(scene, other.figure.view.rig);
            other.spinIdle = 0;
          }
          if (other.spin !== null) {
            if (remoteHero !== null) {
              const spun: SpinPose = other.spin.step(dt, world?.time ?? now / 1000, remoteHero, other.figure.view.rig.root.rotation.y);
              other.figure.view.spin(spun);
              other.figure.blade?.pose(dt, spun.animation !== null, remoteHero);
            } else other.figure.blade?.clear();
            if (!acted.spinning || remoteHero === null) other.spinIdle += dt;
            if (other.spinIdle >= 1) stopSpin(other);
          }
        }
        const floor: number = floorAt(pose.x, pose.z);
        if (!other.resident) {
          if (acted?.shadow !== undefined && acted.shadow !== null) other.shadeColor.set(acted.shadow.color);
          stepShade(other.shade, acted?.shadow?.strength ?? 0, dt);
        }
        other.shown.value = fadeToward(other.shown.value, other.shown.target, dt);
        for (let index: number = other.old.length - 1; index >= 0; index -= 1) {
          const figure: Figure | undefined = other.old[index];
          if (figure === undefined || show(other, figure, pose, acted, floor) > OTHERS.hiddenBelow) continue;
          disposeFigure(figure);
          other.old.splice(index, 1);
        }
        const figure: Figure | null = other.figure;
        const presence: number = figure === null ? 0 : show(other, figure, pose, acted, floor);
        other.ground = { x: pose.x, z: pose.z };
        const shown: number = Math.min(other.shown.value, presence);
        other.pickable = false;
        if (figure !== null) {
          const rise: number = figure.view.headRise(dt);
          const tag: OtherTag = other.tag;
          tag.x = pose.x;
          tag.y = floor + rise + HEAD_TOP.gap;
          tag.z = pose.z;
          tag.shown = shown > OTHERS.hiddenBelow;
          camera.project(tag.x, tag.y, tag.z, point);
          if (other.resident) {
            const plate: ElementSize = plateOf(other);
            const [x, y] = keepTagInView(point.x, point.y, plate.width, plate.height, screen);
            point.set(x, y);
          }
          other.anchor.copy(point);
          const head: boolean = camera.project(pose.x, floor + rise, pose.z, point);
          const feet: boolean = camera.project(pose.x, floor, pose.z, foot);
          if (head && feet && other.here && shown >= OTHERS.pickableFrom) {
            const half: number = Math.max(OTHERS.pickMinWidth, Math.abs(foot.y - point.y) * OTHERS.pickWidth) / 2;
            other.box.minX = foot.x - half - OTHERS.pickPadding;
            other.box.maxX = foot.x + half + OTHERS.pickPadding;
            other.box.minY = Math.min(point.y, foot.y) - OTHERS.pickPadding;
            other.box.maxY = Math.max(point.y, foot.y) + OTHERS.pickPadding;
            other.box.depth = -foot.y;
            other.feet = foot.y;
            other.pickable = true;
          }
        }
        other.label.style.opacity = shown.toFixed(3);
        if (!other.here && other.shown.value <= OTHERS.hiddenBelow && presence <= OTHERS.hiddenBelow) forget(other);
      }
      if (world !== undefined && options.fx !== undefined) options.fx.step(dt, world);
    },
    clear(): void {
      for (const other of others.values()) forget(other);
      options.fx?.clear(lastWorld);
    },
    present: (): readonly string[] => [...others.values()].flatMap((other: Other): string[] => (other.here ? [other.id] : [])),
    performing(id: string): LiveAct | null {
      const other: Other | null = shownTarget(id);
      return other?.gesture.phase.kind === 'once' ? other.gesture.shown : null;
    },
    playerAt(at: ScreenPoint): string | null {
      let best: Other | null = null;
      for (const other of others.values()) {
        if (!other.pickable || at.x < other.box.minX || at.x > other.box.maxX || at.y < other.box.minY || at.y > other.box.maxY) continue;
        if (best === null || other.box.depth < best.box.depth) best = other;
      }
      return best?.id ?? null;
    },
    light(id: string | null): void {
      if (id === lit) return;
      if (lit !== null) others.get(lit)?.label.classList.remove(OTHERS.litClass);
      lit = id;
      if (id !== null) others.get(id)?.label.classList.add(OTHERS.litClass);
    },
    target(id: string): OtherTarget | null {
      const other: Other | null = shownTarget(id);
      return other === null || other.resident ? null : { id: other.id, name: other.called, username: other.username };
    },
    named(name: string): OtherTarget | null {
      const key: string = name.toLowerCase();
      for (const other of others.values()) {
        if (other.here && !other.resident && other.called.toLowerCase() === key) return { id: other.id, name: other.called, username: other.username };
      }
      return null;
    },
    resident(name: string): boolean {
      const key: string = name.toLowerCase();
      for (const other of others.values()) if (other.here && other.resident && other.called.toLowerCase() === key) return true;
      return false;
    },
    residents(): readonly MapCharacter[] {
      const found: MapCharacter[] = [];
      for (const other of others.values()) if (other.here && other.resident && other.figure !== null && other.ground !== null) found.push({ name: other.called, x: other.ground.x, z: other.ground.z });
      return found;
    },
    anchorOf(id: string): ScreenAnchor | null {
      const other: Other | null = shownTarget(id);
      return other === null || other.figure === null ? null : { x: other.anchor.x, top: other.anchor.y, bottom: Math.max(other.anchor.y, other.feet) };
    },
    groundOf(id: string): { readonly x: number; readonly z: number } | null {
      return shownTarget(id)?.ground ?? null;
    },
    headOf(id: string): OtherHead | null {
      const other: Other | null = shownTarget(id);
      return other === null || other.figure === null || !other.tag.shown ? null : { x: other.tag.x, y: other.tag.y, z: other.tag.z };
    },
    holderOf(id: string): HTMLElement | null {
      return shownTarget(id)?.holder ?? null;
    },
    residentNamed(id: string): string | null {
      const other: Other | undefined = others.get(id);
      return other !== undefined && other.here && other.resident ? other.called : null;
    },
    residentId(name: string): string | null {
      const key: string = name.toLowerCase();
      for (const other of others.values()) if (other.here && other.resident && other.called.toLowerCase() === key) return other.id;
      return null;
    },
    tags(): readonly WorldTag[] {
      const found: OtherTag[] = [];
      for (const other of others.values()) if (other.figure !== null) found.push(other.tag);
      return found;
    },
  };
}
