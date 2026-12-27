import type { OrthographicCamera, Scene } from 'three';
import { Box3, DirectionalLight, Group, Vector3 } from 'three';
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { Content, ItemSlot } from '../../sim/content/types.ts';
import { heroRig } from '../../sim/hero.ts';
import { heroBase, lookOf } from '../../sim/wear.ts';
import type { Look } from '../../sim/wear.ts';
import type { Equipment, PlayerState, World } from '../../sim/world/types.ts';
import type { GearPose, GearStudio, GearTrial, GearView } from '../hud/try-on-gear.ts';
import { actorBounds } from './actor-bounds.ts';
import type { CharacterLibrary, Dresser, LoadedRig, RigInstance } from './character-loader.ts';
import { hasWear, loadNeeds, updateRigAnimation } from './character-loader.ts';
import { createHeroDresser } from './dressed-hero.ts';
import { figureNeeds } from './item-pictures-start.ts';
import { PORTRAIT, standingIdle, turnWidth } from './item-thumbnails.ts';
import type { StudioFigure, ThumbnailStudio } from './item-thumbnails.ts';

const FIT = {
  width: 800, height: 900, margin: 1.105, idle: 0.68,
  rim: { colour: 0xffd197, power: 2.3, x: 1.5, y: 2.6, z: -3 },
  weaponMargin: 1.2, minimumWeaponHeight: 0.86,
  detail: {
    weapon: { y: 1.04, height: 1.32 },
    head: { y: 1.59, height: 0.84 },
    chest: { y: 1.27, height: 1.05 },
    hands: { y: 1.02, height: 1.16 },
    legs: { y: 0.66, height: 1.19 },
    feet: { y: 0.26, height: 0.75 },
    charm: { y: 1.39, height: 0.78 },
  },
} as const;

interface Models {
  readonly library: CharacterLibrary;
  readonly loader: GLTFLoader;
  readonly dresser: Dresser;
}

interface Frame {
  readonly center: Vector3;
  readonly height: number;
}

export function fitGear(bounds: Box3): Frame {
  const size = bounds.getSize(new Vector3());
  return { center: bounds.getCenter(new Vector3()), height: Math.max(size.y, turnWidth(size) * FIT.height / FIT.width) * FIT.margin };
}

function closeUp(slot: ItemSlot, rig: RigInstance): Frame {
  const scale: number = rig.def.scale;
  if (slot === 'weapon') {
    const held = new Box3();
    const part = new Box3();
    for (const weapon of rig.inHands?.() ?? []) held.union(actorBounds(weapon, part));
    if (!held.isEmpty()) {
      const size = held.getSize(new Vector3());
      return { center: held.getCenter(new Vector3()), height: Math.max(FIT.minimumWeaponHeight * scale, size.y, turnWidth(size) * FIT.height / FIT.width) * FIT.weaponMargin };
    }
  }
  const detail = FIT.detail[slot];
  return { center: new Vector3(0, detail.y * scale, 0), height: detail.height * scale };
}

export function fittingLooks(content: Content, player: PlayerState, trial: GearTrial): readonly Look[] {
  const rig = heroRig(content, player.hero);
  const clothes = heroBase(content, rig, player.appearance);
  return [trial.equipped, trial.alternative].map((gear: Equipment): Look => lookOf(content, rig, clothes, gear));
}

function fittingStage(scene: Scene, camera: OrthographicCamera, content: Content, player: PlayerState, library: CharacterLibrary, loaded: LoadedRig, trial: GearTrial, pose: () => GearPose): StudioFigure {
  const pivot = new Group();
  const rim = new DirectionalLight(FIT.rim.colour, FIT.rim.power);
  rim.position.set(FIT.rim.x, FIT.rim.y, FIT.rim.z);
  const dress = createHeroDresser(content, library, true);
  const figures: RigInstance[] = [];
  const dispose = (): void => {
    pivot.removeFromParent();
    rim.removeFromParent();
    for (const figure of figures) figure.dispose();
  };
  const prepare = (gear: Equipment): RigInstance => {
    const rig = dress(loaded, player, gear, 'pieces');
    figures.push(rig);
    rig.mixer.clipAction(standingIdle(rig)).play();
    rig.mixer.update(0);
    pivot.add(rig.root);
    rig.root.updateMatrixWorld(true);
    return rig;
  };
  try {
    const worn = prepare(trial.equipped);
    const candidate = prepare(trial.alternative);
    const whole = fitGear(actorBounds(worn.root, new Box3()).union(actorBounds(candidate.root, new Box3())));
    const detail = closeUp(trial.slot, trial.wearing ? worn : candidate);
    scene.add(pivot, rim);
    const center = new Vector3();
    return {
      step(dt: number): void {
        const view = pose();
        const amount: number = view.detail;
        const height: number = whole.height + (detail.height - whole.height) * amount;
        center.lerpVectors(whole.center, detail.center, amount);
        pivot.rotation.y = PORTRAIT.facing + view.angle;
        camera.top = height / 2;
        camera.bottom = -camera.top;
        camera.right = camera.top * FIT.width / FIT.height;
        camera.left = -camera.right;
        camera.updateProjectionMatrix();
        worn.root.visible = view.worn;
        candidate.root.visible = !view.worn;
        for (const figure of figures) {
          figure.root.position.copy(center).negate();
          if (dt > 0) {
            updateRigAnimation(figure, dt * FIT.idle);
            figure.stepSecondaryMotion?.(dt, 0, null);
          }
        }
      },
      dispose,
    };
  } catch (error) {
    dispose();
    throw error;
  }
}

export function createGearTryOn(world: World, { library, loader, dresser }: Models, preview: ThumbnailStudio['preview']): GearStudio {
  return async (trial: GearTrial, signal: AbortSignal): Promise<GearView | null> => {
    const { content, player } = world;
    const rig = heroRig(content, player.hero);
    const looks = fittingLooks(content, player, trial);
    const attachments = new Set<string>();
    const wearables = new Set<string>();
    for (const look of looks) {
      const needs = figureNeeds(content, { rig, look, key: rig });
      for (const id of needs.attachments) attachments.add(id);
      for (const id of needs.wearables) wearables.add(id);
    }
    await loadNeeds(loader, content, dresser, library, { rigs: new Set([rig]), attachments, wearables });
    if (signal.aborted) return null;
    const loaded = library.rigs.get(rig);
    if (loaded === undefined || !looks.every((look: Look): boolean => hasWear(library, loaded.def.frame, look.wearables, look.held))) return null;
    let pose: GearPose = { angle: 0, detail: 0, worn: trial.wearing };
    const stage = await preview((scene: Scene, camera: OrthographicCamera): StudioFigure => fittingStage(scene, camera, content, player, library, loaded, trial, (): GearPose => pose));
    return {
      draw(dt: number, target: HTMLCanvasElement, next: GearPose): boolean {
        pose = next;
        return stage.draw(dt, target, FIT.width, FIT.height);
      },
      dispose: (): void => stage.dispose(),
    };
  };
}
