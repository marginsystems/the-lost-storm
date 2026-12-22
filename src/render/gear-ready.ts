import type { Camera, Material, Object3D, Scene, Texture } from 'three';
import { Mesh, MeshStandardMaterial } from 'three';
import type { ItemSlot } from '../../sim/content/types.ts';
import type { WearableDef } from '../../sim/content/wear-types.ts';
import { wearKey, type Look } from '../../sim/wear.ts';
import type { Equipment } from '../../sim/world/types.ts';
import { armourPanel } from './armour-finish.ts';
import { keptMaps } from './character-loader.ts';
import { warmRoots, type MomentCompiler } from './moment-warm.ts';
import type { FramePacer } from './paced-work.ts';
import { looksOf, programLook } from './program-look.ts';
import { asSeeThrough, opaqueSwitchables } from './see-through.ts';

export const GEAR_READY = { longestHold: 1.5 } as const;

export type GearCompiler = (root: Object3D, worn: Object3D) => Promise<void>;

export interface GearTwin {
  readonly root: Object3D;
  dispose(): void;
}

export interface GearReadyDeps {
  readonly slots: readonly ItemSlot[];
  readonly pieces: (equipped: Equipment) => readonly string[];
  readonly build: (equipped: Equipment) => GearTwin | null;
  readonly compile: (root: Object3D) => Promise<void>;
}

export interface GearReady {
  shown(): Equipment;
  step(dt: number, equipped: Equipment): boolean;
  wear(equipped: Equipment): void;
  relight(): void;
}

interface Fitting {
  readonly equipped: Equipment;
  readonly pieces: readonly string[];
  twin: GearTwin | null;
  held: number;
  done: boolean;
}

export function createGearReady(deps: GearReadyDeps, worn: Equipment): GearReady {
  let shown: Equipment = { ...worn };
  let ready: Set<string> = new Set<string>(deps.pieces(shown));
  let fitting: Fitting | null = null;
  let spent: GearTwin | null = null;
  const same = (one: Equipment, other: Equipment): boolean => deps.slots.every((slot: ItemSlot): boolean => (one[slot]?.base ?? null) === (other[slot]?.base ?? null));
  const stop = (): void => {
    fitting?.twin?.dispose();
    fitting = null;
  };
  const build = (next: Fitting): void => {
    const twin: GearTwin | null = deps.build(next.equipped);
    if (twin === null) return;
    next.twin = twin;
    const finish = (): void => {
      next.done = true;
    };
    void deps.compile(twin.root).then(finish, (): void => {
      next.held = GEAR_READY.longestHold;
    });
  };
  const adopt = (next: Fitting): void => {
    shown = next.equipped;
    if (next.done) for (const piece of next.pieces) ready.add(piece);
    spent = next.twin;
    fitting = null;
  };
  return {
    shown: (): Equipment => shown,
    step(dt: number, equipped: Equipment): boolean {
      spent?.dispose();
      spent = null;
      if (same(shown, equipped)) {
        stop();
        return false;
      }
      if (fitting === null || !same(fitting.equipped, equipped)) {
        stop();
        const next: Fitting = { equipped: { ...equipped }, pieces: deps.pieces(equipped), twin: null, held: 0, done: false };
        next.done = next.pieces.every((piece: string): boolean => ready.has(piece));
        fitting = next;
      }
      const next: Fitting = fitting;
      next.held += dt;
      if (!next.done && next.twin === null) build(next);
      if (!next.done && next.held < GEAR_READY.longestHold) return false;
      adopt(next);
      return true;
    },
    wear(equipped: Equipment): void {
      stop();
      shown = { ...equipped };
      for (const piece of deps.pieces(shown)) ready.add(piece);
    },
    relight(): void {
      ready = new Set<string>(deps.pieces(shown));
    },
  };
}

export interface WornModel {
  readonly def: Pick<WearableDef, 'region' | 'accent' | 'pieceTints'>;
  readonly finish?: unknown;
  readonly drawn: readonly Mesh[];
}

export interface GearModels {
  readonly wearables: ReadonlyMap<string, WornModel>;
  readonly attachments: ReadonlyMap<string, { readonly template: Object3D }>;
}

function dressedAs({ material, geometry }: Mesh, { def, finish }: WornModel): string {
  const materials: readonly Material[] = Array.isArray(material) ? material : [material];
  return materials.map((entry: Material): string => `${finish === undefined ? null : armourPanel(entry.name, def.region, geometry)} ${entry instanceof MeshStandardMaterial ? keptMaps(entry) : null}`).join(' ');
}

export function gearLooks(library: GearModels, frame: string, look: Pick<Look, 'wearables' | 'held'>): string[] {
  const looks: Set<string> = new Set<string>();
  for (const id of look.wearables) {
    const model: WornModel | undefined = library.wearables.get(wearKey(frame, id));
    if (model === undefined) {
      looks.add(`unloaded ${id}`);
      continue;
    }
    const cut: string = [model.def.region, model.def.accent !== undefined, model.def.pieceTints !== undefined, model.finish !== undefined].join(' ');
    for (const mesh of model.drawn) looks.add(`worn ${cut} ${dressedAs(mesh, model)} ${programLook(mesh)}`);
  }
  for (const id of look.held) {
    const template: Object3D | undefined = library.attachments.get(id)?.template;
    if (template === undefined) looks.add(`unloaded ${id}`);
    else for (const held of looksOf(template)) looks.add(`held ${held}`);
  }
  return [...looks];
}

function isMesh(object: Object3D): object is Mesh {
  return object instanceof Mesh;
}

export function freshMeshes(root: Object3D, worn: Object3D): Mesh[] {
  const known: Set<string> = looksOf(worn);
  const fresh: Mesh[] = [];
  root.traverse((object: Object3D): void => {
    if (isMesh(object) && !known.has(programLook(object))) fresh.push(object);
  });
  return fresh;
}

export function gearCompiler(renderer: MomentCompiler, camera: Camera, scene: Scene, pacer: FramePacer): GearCompiler {
  const uploaded: WeakMap<Texture, number> = new WeakMap<Texture, number>();
  return async (root: Object3D, worn: Object3D): Promise<void> => {
    const fresh: Mesh[] = freshMeshes(root, worn);
    if (fresh.length === 0) return;
    const compile = (): Promise<void> => warmRoots(renderer, fresh, camera, scene, uploaded, pacer);
    const switchable: Material[] = [...new Set(fresh.flatMap(opaqueSwitchables))];
    const clear: Promise<void> = switchable.length > 0 ? asSeeThrough(switchable, compile) : Promise.resolve();
    await Promise.all([clear, compile()]);
  };
}
