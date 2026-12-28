import type { Camera, Light, Material, Object3D, Scene } from 'three';
import { Mesh, MeshStandardMaterial } from 'three';
import type { ItemSlot } from '../../sim/content/types.ts';
import type { WearableDef } from '../../sim/content/wear-types.ts';
import { wearKey, type Look } from '../../sim/wear.ts';
import type { Equipment } from '../../sim/world/types.ts';
import { armourPanel } from './armour-finish.ts';
import { keptMaps } from './character-loader.ts';
import { shownLights } from './next-lights.ts';
import { looksOf, programLook } from './program-look.ts';
import type { AheadPace } from './shaders-ahead.ts';
import { compileAhead, drawAhead, type ShaderCompiler } from './warm-up.ts';

export const GEAR_READY = { longestHold: 4, linksAtOnce: 4 } as const;

type Live = () => boolean;

export type GearCompiler = (root: Object3D, worn: Object3D, live: Live) => Promise<void>;

export interface GearTwin {
  readonly root: Object3D;
  dispose(): void;
}

export interface GearReadyDeps {
  readonly slots: readonly ItemSlot[];
  readonly pieces: (equipped: Equipment) => readonly string[];
  readonly build: (equipped: Equipment) => GearTwin | null;
  readonly compile: (root: Object3D, live: Live) => Promise<void>;
  readonly lighting: () => string;
}

export interface GearReady {
  shown(): Equipment;
  step(dt: number, equipped: Equipment): boolean;
  wear(equipped: Equipment): void;
  fitAhead(equipped: Equipment, compile: GearReadyDeps['compile']): Promise<boolean>;
  relight(): void;
}

interface Fitting {
  readonly equipped: Equipment;
  readonly pieces: readonly string[];
  twin: GearTwin | null;
  held: number;
  done: boolean;
}

function litAs(lighting: string, piece: string): string {
  return `${lighting} ${piece}`;
}

export function createGearReady(deps: GearReadyDeps, worn: Equipment): GearReady {
  let shown: Equipment = { ...worn };
  let ready: Set<string> = new Set<string>(deps.pieces(shown));
  let fitting: Fitting | null = null;
  let spent: GearTwin | null = null;
  const ahead: Set<string> = new Set<string>();
  const prepared = (pieces: readonly string[]): boolean => {
    const unseen: readonly string[] = pieces.filter((piece: string): boolean => !ready.has(piece));
    if (unseen.length === 0) return true;
    const lighting: string = deps.lighting();
    return unseen.every((piece: string): boolean => ahead.has(litAs(lighting, piece)));
  };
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
    void deps.compile(twin.root, (): boolean => fitting === next).then(finish, (): void => {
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
        next.done = prepared(next.pieces);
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
    async fitAhead(equipped: Equipment, compile: GearReadyDeps['compile']): Promise<boolean> {
      const pieces: readonly string[] = deps.pieces(equipped);
      if (prepared(pieces)) return true;
      const twin: GearTwin | null = deps.build(equipped);
      if (twin === null) return false;
      const lighting: string = deps.lighting();
      const live = (): boolean => deps.lighting() === lighting;
      try {
        await compile(twin.root, live);
        if (!live()) return false;
        for (const piece of pieces) ahead.add(litAs(lighting, piece));
        return true;
      } finally {
        twin.dispose();
      }
    },
    relight(): void {
      ready = new Set<string>(deps.pieces(shown));
    },
  };
}

export interface WornModel {
  readonly def: Pick<WearableDef, 'region' | 'accent' | 'pieceTints' | 'overlay'>;
  readonly finish?: unknown;
  readonly drawn: readonly Mesh[];
}

export interface GearModels {
  readonly wearables: ReadonlyMap<string, WornModel>;
  readonly attachments: ReadonlyMap<string, { readonly template: Object3D }>;
}

function dressedAs({ material, geometry }: Mesh, { def, finish }: WornModel, frame: string): string {
  const materials: readonly Material[] = Array.isArray(material) ? material : [material];
  return materials.map((entry: Material): string => `${finish === undefined ? null : armourPanel(entry.name, def.region, geometry, def.overlay?.frame === frame)} ${entry instanceof MeshStandardMaterial ? keptMaps(entry) : null}`).join(' ');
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
    for (const mesh of model.drawn) looks.add(`worn ${cut} ${dressedAs(mesh, model, frame)} ${programLook(mesh)}`);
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
    if (isMesh(object) && (known.size === 0 || !known.has(programLook(object)))) fresh.push(object);
  });
  return fresh;
}

export function gearCompiler(renderer: ShaderCompiler, camera: Camera, scene: Scene, pace: AheadPace): GearCompiler {
  return async (root: Object3D, worn: Object3D, live: Live): Promise<void> => {
    const fresh: Mesh[] = freshMeshes(root, worn);
    if (fresh.length === 0) return;
    const lights: readonly Light[] = shownLights(scene);
    await compileAhead(renderer, scene, lights, fresh, camera, pace.build, live, pace.links);
    await drawAhead(renderer, scene, lights, fresh, camera, pace.draw, live);
  };
}
