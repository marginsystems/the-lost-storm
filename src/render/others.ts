import type { AnimationClip, Scene } from 'three';
import { Color, Vector2 } from 'three';
import type { Content } from '../../sim/content/types.ts';
import type { PlayerState, World } from '../../sim/world/types.ts';
import { heroRig } from '../../sim/hero.ts';
import type { CharacterNeeds, Look } from '../../sim/wear.ts';
import { frameOf, heroBase, lookOf, wearKey, wornBasesOf } from '../../sim/wear.ts';
import type { LiveEvent } from '../backend/live.ts';
import type { LiveMove, LivePlayer, Worn } from '../backend/live-protocol.ts';
import type { ActorPose, ActorView } from './actor-view.ts';
import { ACTOR, createActorView } from './actor-view.ts';
import type { CharacterLibrary, LoadedRig } from './character-loader.ts';
import { hasWear, instantiateRig } from './character-loader.ts';
import type { GhostUniforms } from './ghost-material.ts';
import { createGhostUniforms } from './ghost-material.ts';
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
import { SEES_ALL } from './sight.ts';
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
import { createSpinView } from './spin-view.ts';

export const OTHERS = {
  hiddenBelow: 0.01,
  labelClass: 'player-label',
  holderClass: 'player-plate',
  residentClass: 'resident',
  leavingClass: 'leaving',
  litClass: 'lit',
  leaveMs: 400,
  retryMs: 3000,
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

export type LoadNeeds = (needs: CharacterNeeds) => Promise<void>;

export type FloorAt = (x: number, z: number) => number;

export interface OthersOptions {
  readonly scene: Scene;
  readonly library: CharacterLibrary;
  readonly content: Content;
  readonly feather: boolean;
  readonly camera: IsoCamera;
  readonly labels: HTMLElement;
  readonly load: LoadNeeds;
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
  count(): number;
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
  readonly blink: Blink | null;
  readonly view: ActorView;
  readonly ghost: GhostUniforms;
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

interface Dressed {
  readonly rig: string;
  readonly look: Look;
  readonly key: string;
}

const WHITE: Color = new Color(0xffffff);
const NO_SPIN: SpinPose = { animation: null, turn: 0, lean: 0, leanAt: 0, cycle: null, clips: null };

function stopSpin(other: Other): void {
  if (other.spin === null) return;
  other.figure?.view.spin(NO_SPIN);
  for (const figure of other.old) figure.view.spin(NO_SPIN);
  other.spin.dispose();
  other.spin = null;
  other.spinIdle = 0;
}

function dressedFor(content: Content, hero: string | null, worn: Worn): Dressed {
  const rig: string = heroRig(content, hero);
  const look: Look = lookOf(content, rig, heroBase(content, rig), wornBasesOf(worn));
  return { rig, look, key: `${rig}#${look.wearables.join('|')}#${look.held.join('|')}` };
}

function needsOf(content: Content, dressed: Dressed): CharacterNeeds {
  const frame: string = frameOf(content, dressed.rig);
  return { rigs: new Set<string>([dressed.rig]), wearables: new Set<string>(dressed.look.wearables.map((id: string): string => wearKey(frame, id))), attachments: new Set<string>(dressed.look.held) };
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
  figure.blink?.dispose();
  figure.view.dispose();
}

export function createOthers(options: OthersOptions): Others {
  const { content, library, scene, camera } = options;
  const sight: Sight = options.sight ?? SEES_ALL;
  const others: Map<string, Other> = new Map<string, Other>();
  const loading: Set<string> = new Set<string>();
  const retryAt: Map<string, number> = new Map();
  const point: Vector2 = new Vector2();
  const foot: Vector2 = new Vector2();
  let lit: string | null = null;
  let lastWorld: World | null = null;
  const screen: ElementSize = watchSize(options.labels);
  const plateOf = (other: Other): ElementSize => {
    if (other.plate !== null) return other.plate;
    const plate: Element | null = other.holder.lastElementChild;
    const measured: ElementSize = plate instanceof HTMLElement ? { width: plate.offsetWidth, height: plate.offsetHeight } : { width: 0, height: 0 };
    if (measured.width > 0) other.plate = measured;
    return measured;
  };

  const readyRig = (dressed: Dressed): LoadedRig | null => {
    const loaded: LoadedRig | undefined = library.rigs.get(dressed.rig);
    if (loaded === undefined || !hasWear(library, loaded.def.frame, dressed.look.wearables, dressed.look.held)) return null;
    return loaded;
  };

  const makeFigure = (other: Other, dressed: Dressed, facing: number): Figure | null => {
    const loaded: LoadedRig | null = readyRig(dressed);
    if (loaded === null) return null;
    const ghost: GhostUniforms = createGhostUniforms(WHITE, 0);
    ghost.rim.value = 0;
    ghost.dissolve.value = 1;
    const view: ActorView = createActorView(instantiateRig(loaded, library, { tint: content.player.tint, glow: content.player.color, ghost, feather: options.feather }, 'together'), 1, facing, ACTOR.friendlyHover);
    view.rig.setGear(dressed.look.held);
    view.rig.setWear(dressed.look.wearables, dressed.look.hidden);
    view.setShadowOpacity(0);
    scene.add(view.rig.root);
    const presence: Fade = { value: 0, target: other.here ? 1 : 0 };
    const blink: Blink | null = other.resident && other.called === 'Wayfarer' ? createWayfarerBlink(view.rig.root) : null;
    return { view, ghost, blink, key: dressed.key, presence, loaded, cued: -1, actionCued: 0, bare: true };
  };

  const request = (dressed: Dressed): void => {
    if (loading.has(dressed.key) || (retryAt.get(dressed.key) ?? 0) > options.clock()) return;
    loading.add(dressed.key);
    const fetch = async (): Promise<void> => {
      try {
        await options.load(needsOf(content, dressed));
        if (readyRig(dressed) === null) retryAt.set(dressed.key, options.clock() + OTHERS.retryMs);
        else retryAt.delete(dressed.key);
      } catch {
        retryAt.set(dressed.key, options.clock() + OTHERS.retryMs);
      }
      loading.delete(dressed.key);
    };
    void fetch();
  };

  const redress = (other: Other, facing: number): void => {
    const dressed: Dressed = dressedFor(content, other.hero, other.worn);
    if (other.figure?.key === dressed.key) return;
    let made: Figure | null = makeFigure(other, dressed, facing);
    if (made === null) {
      request(dressed);
      if (other.figure !== null || !library.rigs.has(dressed.rig)) return;
      const base: Dressed = dressedFor(content, other.hero, {});
      if (base.key === dressed.key) return;
      made = makeFigure(other, base, facing);
      if (made === null) {
        request(base);
        return;
      }
    }
    if (other.figure !== null) {
      other.figure.presence.target = 0;
      other.old.push(other.figure);
    }
    other.figure = made;
  };

  const rename = (other: Other, name: string): void => {
    if (other.called === name) return;
    other.called = name;
    const old: HTMLElement = other.name;
    const fresh: HTMLElement = document.createElement('b');
    fresh.textContent = name;
    old.after(fresh);
    old.classList.add(OTHERS.leavingClass);
    window.setTimeout((): void => {
      old.remove();
      other.plate = null;
    }, OTHERS.leaveMs);
    other.name = fresh;
    other.plate = null;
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
      rename(known, player.name);
      placeAct(known.gesture, player.act ?? null);
      known.shown.target = 1;
      if (known.figure !== null) known.figure.presence.target = 1;
      return;
    }
    const label: HTMLDivElement = document.createElement('div');
    label.className = OTHERS.labelClass;
    label.classList.toggle(OTHERS.residentClass, player.resident === true);
    const inner: HTMLSpanElement = document.createElement('span');
    const name: HTMLElement = document.createElement('b');
    name.textContent = player.name;
    inner.append(name);
    const holder: HTMLDivElement = document.createElement('div');
    holder.className = OTHERS.holderClass;
    holder.append(inner);
    label.append(holder);
    label.style.opacity = '0';
    options.labels.append(label);
    others.set(player.id, { id: player.id, track: createTrack(sample), label, holder, name, called: player.name, username: player.username, resident: player.resident === true, shown: { value: 0, target: 1 }, box: { minX: 0, minY: 0, maxX: 0, maxY: 0, depth: 0 }, pickable: false, anchor: new Vector2(), feet: 0, ground: null, old: [], hero: player.hero, worn: player.worn, here: true, figure: null, plate: null, gesture: createGestureState(), action: createOtherActionState(), shade: { value: 0, speed: 0 }, shadeColor: new Color(), spin: null, spinIdle: 0, tag: { element: label, x: 0, y: 0, z: 0, shown: false } });
    const added: Other | undefined = others.get(player.id);
    if (added !== undefined) placeAct(added.gesture, player.act ?? null);
  };

  const depart = (other: Other): void => {
    other.here = false;
    other.pickable = false;
    other.shown.target = 0;
    resetOtherAction(other.action);
    stopSpin(other);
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
    options.fx?.forget(other.id, lastWorld);
    if (other.figure !== null) disposeFigure(other.figure);
    for (const figure of other.old.splice(0, other.old.length)) disposeFigure(figure);
    other.label.remove();
    others.delete(other.id);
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
          if (event.name !== null) rename(other, event.name);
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
        case 'said':
        case 'whisper':
        case 'unsent':
        case 'refused':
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
        figure.view.rig.root.visible = presence > OTHERS.hiddenBelow;
        if (!other.resident) figure.view.rig.setShade(other.shadeColor, other.shade.value, true, 0);
        figure.view.sync(dt, poseFrom(pose, acted), {
          rise: 1,
          floor,
          turnRate: other.resident ? ACTOR.npcTurnRate : ACTOR.turnRate,
          seen: sight.sees(pose.x, floor + figure.view.height / 2, pose.z, figure.view.height),
          runningLean: !other.resident && !reduced && acted?.action === null,
          reducePhysiqueMotion: reduced,
        });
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
            other.spinIdle = 0;
            other.figure.view.spin(other.spin.step(dt, world?.time ?? now / 1000, remoteHero));
          } else if (other.spin !== null) {
            if (remoteHero !== null) other.figure.view.spin(other.spin.step(dt, world?.time ?? now / 1000, remoteHero));
            other.spinIdle += dt;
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
          if (head && feet && other.here && !other.resident && shown >= OTHERS.pickableFrom) {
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
    count(): number {
      return [...others.values()].filter((other: Other): boolean => other.here).length;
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
