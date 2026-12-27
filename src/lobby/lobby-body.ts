import type { AnimationClip, Object3D } from 'three';
import { Mesh, MeshBasicMaterial } from 'three';
import type { HeroAppearance } from '../../sim/appearance.ts';
import { plainHero } from '../../sim/appearance.ts';
import type { Content, HeroDef } from '../../sim/content/types.ts';
import { MAGE_RIG } from '../../sim/mage-looks.ts';
import type { Look } from '../../sim/wear.ts';
import { heroBase, lookOf } from '../../sim/wear.ts';
import type { Equipment } from '../../sim/world/types.ts';
import { instantiateRig, updateRigAnimation } from '../render/character-loader.ts';
import type { CharacterLibrary, LoadedRig, RigInstance } from '../render/character-loader.ts';
import { footing, lowestOf } from './foot-plant.ts';
import type { Footing } from './foot-plant.ts';
import type { CastBody } from './hero-cast.ts';
import { createLobbyRest, type LobbyRest, type LobbyStanding } from './lobby-rest.ts';
import { bodyRoles, createLobbyLife } from './lobby-life.ts';
import type { BodyRoles, LobbyLife } from './lobby-life.ts';

export const LOBBY_BODY = {
  facing: -0.34,
  footSamples: 16,
  samplesPerTurn: 4,
  soleClearance: 0.002,
} as const;

export interface LobbyLook {
  readonly equipped: Equipment;
  readonly rig: string;
  readonly appearance?: HeroAppearance;
  readonly live?: boolean;
}

export type IdleSource = Pick<RigInstance, 'clips' | 'armed' | 'stance'>;

export function lobbyStanding(rig: IdleSource, weaponEquipped: boolean): LobbyStanding {
  const { idle, rest } = weaponEquipped ? ((rig.armed() ? rig.stance() : null) ?? rig.clips) : (rig.clips.unarmed ?? rig.clips);
  return { idle: rest?.loop ?? idle, rest };
}

export function floorLift(lows: readonly number[], clearance: number): number {
  if (lows.length === 0) return 0;
  return clearance - Math.min(...lows);
}

export function wornLook(content: Content, look: LobbyLook): Look {
  return lookOf(content, look.rig, heroBase(content, look.rig, look.appearance), look.equipped);
}

export function clothesKey(library: Pick<CharacterLibrary, 'attachments'>, worn: Look): string {
  const inHand: readonly string[] = worn.held.filter((id: string): boolean => library.attachments.has(id));
  return `${worn.wearables.join('|')}#${worn.hidden.join('|')}#${inHand.join('|')}`;
}

export function bodyKey(content: Content, library: Pick<CharacterLibrary, 'attachments'>, look: LobbyLook): string {
  return `${look.rig}#${clothesKey(library, wornLook(content, look))}#${look.appearance === undefined ? '' : JSON.stringify(look.appearance)}`;
}

export interface LobbyBody extends CastBody {
  readonly rigId: string;
  readonly shaped: boolean;
  readonly live: boolean;
  readonly rig: RigInstance;
  readonly loaded: LoadedRig;
  readonly held: readonly string[];
  wear(look: LobbyLook): void;
  step(dt: number, share: number, still: boolean): void;
}

export interface LobbyBodyParts {
  readonly content: Content;
  readonly library: CharacterLibrary;
  readonly loaded: LoadedRig;
  readonly look: LobbyLook;
  readonly seed: number;
  readonly turn: () => Promise<void>;
  readonly warm: (root: Object3D) => Promise<void>;
  readonly stage: (root: Object3D) => void;
  readonly worn: (body: LobbyBody) => void;
}

function casters(root: Object3D): Object3D[] {
  const found: Object3D[] = [];
  root.traverse((node: Object3D): void => {
    if (!(node instanceof Mesh && node.material instanceof MeshBasicMaterial)) found.push(node);
  });
  return found;
}

function setCasting(root: Object3D, casts: boolean): void {
  for (const node of casters(root)) node.castShadow = casts;
}

type FitStep = 'unseen' | 'dressed';

export function* footSteps(rig: Pick<RigInstance, 'mixer' | 'root' | 'restoreSecondaryMotion'>, clip: AnimationClip, layers?: Pick<LobbyRest, 'solo' | 'show'>): Generator<FitStep, void, void> {
  const action = rig.mixer.clipAction(clip);
  let time: number = action.time;
  let height: number = rig.root.position.y;
  const lows: number[] = [];
  let found: Footing | null = null;
  for (let sample: number = 0; sample < LOBBY_BODY.footSamples; sample += 1) {
    rig.root.position.y = 0;
    action.time = (clip.duration * sample) / LOBBY_BODY.footSamples;
    rig.restoreSecondaryMotion?.();
    layers?.solo(clip);
    rig.mixer.update(0);
    layers?.show();
    found ??= footing(rig.root);
    const low: number = sample === 0 ? found.lowest : lowestOf(rig.root, found.low);
    if (Number.isFinite(low)) lows.push(low);
    if (sample % LOBBY_BODY.samplesPerTurn !== 0) continue;
    action.time = time;
    rig.root.position.y = height;
    rig.mixer.update(0);
    yield 'dressed';
    time = action.time;
    height = rig.root.position.y;
  }
  action.time = time;
  rig.root.position.y = floorLift(lows, LOBBY_BODY.soleClearance);
}

export function createLobbyBody(parts: LobbyBodyParts): LobbyBody {
  const { content, library, loaded } = parts;
  let look: LobbyLook = parts.look;
  let rig: RigInstance | null = null;
  let life: LobbyLife | null = null;
  let resting: LobbyRest | null = null;
  let standing: LobbyStanding = { idle: loaded.clips.idle, rest: undefined };
  let held: readonly string[] = [];
  let fitted: LobbyLook | null = null;
  let clothes: string = '';
  let built: boolean = false;
  let shownAt: number = -1;
  let casting: boolean = true;

  const made = (): RigInstance => {
    if (rig !== null) return rig;
    const secondaryMotion: boolean = look.rig === MAGE_RIG || content.player.heroes.some((entry: HeroDef): boolean => entry.rig === look.rig && plainHero(entry.id));
    const next: RigInstance = instantiateRig(loaded, library, { hero: content, tint: content.player.tint, glow: content.player.color, ghost: null, feather: true, secondaryMotion, ...(look.appearance === undefined ? {} : { appearance: look.appearance }) });
    next.root.rotation.y = LOBBY_BODY.facing;
    const roles: BodyRoles = bodyRoles(loaded.def.bodyParts);
    const mage: boolean = look.rig === MAGE_RIG;
    life = createLobbyLife(next.root, parts.seed, mage ? { head: roles.head, torso: loaded.def.bodyParts['chest'] ?? roles.torso } : roles, mage || look.rig === 'hero_man');
    resting = createLobbyRest(next, Math.random);
    rig = next;
    return next;
  };

  const fit = function* fit(): Generator<FitStep, void, void> {
    const asked: LobbyLook = look;
    const body: RigInstance = made();
    yield 'unseen';
    if (asked.appearance !== undefined && fitted !== null && asked.appearance !== fitted.appearance) body.setAppearance(asked.appearance);
    fitted = asked;
    const worn: Look = wornLook(content, asked);
    const next: string = clothesKey(library, worn);
    if (next === clothes) return;
    clothes = next;
    body.setWear(worn.wearables, worn.hidden);
    yield 'unseen';
    body.setGear(worn.held);
    held = worn.held;
    setCasting(body.root, casting);
    body.restoreSecondaryMotion?.();
    standing = lobbyStanding(body, asked.equipped.weapon !== null);
    if (resting?.interrupted === false) resting.turnTo(standing);
    else resting?.cut(standing);
    parts.worn(self);
    yield* footSteps(body, standing.idle, resting ?? undefined);
    yield 'dressed';
    body.stepSecondaryMotion?.(0, 0, 0, false);
  };

  const finish = async (work: Generator<FitStep, void, void>, live: () => boolean): Promise<void> => {
    if (!live() || work.next().done === true) return;
    await parts.turn();
    await finish(work, live);
  };

  const build = async (): Promise<void> => {
    const asked: LobbyLook = look;
    await finish(fit(), (): boolean => true);
    if (asked !== look) await build();
  };

  const self: LobbyBody = {
    rigId: loaded.def.id,
    shaped: parts.look.appearance !== undefined,
    get live(): boolean {
      return look.live === true;
    },
    get rig(): RigInstance {
      return made();
    },
    loaded,
    get held(): readonly string[] {
      return held;
    },
    async prepare(): Promise<void> {
      await build();
      made().setFade(1);
      await parts.warm(made().root);
      built = true;
      if (fitted !== look) self.wear(look);
    },
    enter(): void {
      parts.stage(made().root);
    },
    leave(): void {
      const left: RigInstance = made();
      left.root.removeFromParent();
      left.setGear(held);
      resting?.cut(standing);
    },
    show(amount: number, casts: boolean): void {
      const shown: RigInstance = made();
      if (amount !== shownAt) shown.setFade(amount);
      shownAt = amount;
      shown.root.visible = amount > 0;
      if (casts === casting) return;
      casting = casts;
      setCasting(shown.root, casts);
    },
    dispose(): void {
      rig?.root.removeFromParent();
      rig?.dispose();
      rig = null;
    },
    wear(next: LobbyLook): void {
      look = next;
      if (!built) return;
      const work: Generator<FitStep, void, void> = fit();
      let step: IteratorResult<FitStep, void> = work.next();
      while (step.done !== true && step.value === 'unseen') step = work.next();
      const dressed: string = clothes;
      if (step.done !== true) void parts.turn().then((): Promise<void> => finish(work, (): boolean => rig !== null && clothes === dressed));
    },
    step(dt: number, share: number, still: boolean): void {
      const moved: RigInstance = made();
      resting?.step(dt, share, still);
      updateRigAnimation(moved, dt);
      life?.step(dt, still ? 0 : share);
      moved.stepSecondaryMotion?.(dt, 0, 0, still);
      moved.stepWear(dt);
    },
  };
  return self;
}
