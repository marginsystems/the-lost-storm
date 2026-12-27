import { DoubleSide, MeshStandardMaterial, SkinnedMesh } from 'three';
import type { BufferGeometry } from 'three';
import type { ArmourMaterial, Content, SurfaceDef, WearableDef } from '../../sim/content/types.ts';
import { stepSpring, type Spring } from '../hud/character-spring.ts';
import type { LoadedRig } from './character-library.ts';
import type { HeroPhysique } from './hero-physique.ts';
import { hunterCoat } from './hunter-coat.ts';
import { mantleCut, type Cut } from './mantle-pattern.ts';
import { surfaceMaterial } from './surfaces.ts';
import { vesperArmour } from './vesper-armour.ts';

interface Wardrobe {
  readonly cut: Cut;
  readonly coat: BufferGeometry;
  readonly plates: Map<string, BufferGeometry>;
}

export interface HeroMantle {
  equip(style: ArmourMaterial, chest?: WearableDef): void;
  step(dt: number, gait: number, turn: number | null, reduced?: boolean, acting?: boolean, fallen?: boolean): void;
  dispose(): void;
}

interface Fitting {
  readonly rig: LoadedRig;
  readonly player: Content;
  readonly anchor: SkinnedMesh;
  readonly physique: HeroPhysique | null;
  readonly shadows: boolean;
  readonly shade: (material: MeshStandardMaterial) => MeshStandardMaterial;
}

const SWING = {
  maxStep: 0.06, fullSpeed: 6.4, gait: 0.82, turn: 5, wind: 0.048, wave: 2.8,
  gust: 0.19, swing: 0.64, recoil: 0.37, attack: 0.3, decay: 6.5, rest: 0.08,
} as const;
const FINISH = {
  leather: { gain: 2.4, metal: 0, rough: 1, normal: 0.27 },
  dark_steel: { gain: 1.8, metal: 0.66, rough: 0.7, normal: 0.29 },
} as const;

const fittings: WeakMap<LoadedRig, Wardrobe> = new WeakMap();

function wardrobe(rig: LoadedRig, anchor: SkinnedMesh): Wardrobe | null {
  const existing: Wardrobe | undefined = fittings.get(rig);
  if (existing !== undefined) return existing;
  const cut: Cut | null = mantleCut(rig.def.id, anchor.skeleton);
  if (cut === null) return null;
  const made: Wardrobe = { cut, coat: hunterCoat(cut), plates: new Map<string, BufferGeometry>() };
  fittings.set(rig, made);
  return made;
}

function source(player: Content, name: keyof typeof FINISH): MeshStandardMaterial {
  const finish = FINISH[name];
  const def: SurfaceDef | undefined = player.surfaces.get(name);
  const surface: MeshStandardMaterial | undefined = def === undefined || typeof document === 'undefined' ? undefined : surfaceMaterial(def, 'solid');
  const material: MeshStandardMaterial = new MeshStandardMaterial({
    name: 'mantle_' + name, vertexColors: true, side: DoubleSide, metalness: finish.metal, roughness: finish.rough,
    map: surface?.map ?? null, normalMap: surface?.normalMap ?? null, roughnessMap: surface?.aoMap ?? null,
    metalnessMap: surface?.metalnessMap ?? null, envMapIntensity: 1.23,
  });
  material.userData['heroSurface'] = true;
  material.normalScale.setScalar(finish.normal);
  if (surface !== undefined) material.color.setScalar(finish.gain);
  return material;
}

function plate(fit: Wardrobe, style: ArmourMaterial, long: boolean): BufferGeometry {
  const key: string = style + (long ? '-coat' : '');
  const existing: BufferGeometry | undefined = fit.plates.get(key);
  if (existing !== undefined) return existing;
  const made: BufferGeometry = vesperArmour(fit.cut, style, long);
  fit.plates.set(key, made);
  return made;
}

function stitch(fitting: Fitting, geometry: BufferGeometry, name: keyof typeof FINISH): SkinnedMesh {
  const { player, anchor, shade, shadows } = fitting;
  const material: MeshStandardMaterial = shade(source(player, name));
  const mesh: SkinnedMesh = new SkinnedMesh(geometry, material);
  mesh.name = material.name;
  mesh.position.copy(anchor.position);
  mesh.quaternion.copy(anchor.quaternion);
  mesh.scale.copy(anchor.scale);
  mesh.bind(anchor.skeleton, anchor.bindMatrix);
  mesh.castShadow = shadows;
  mesh.frustumCulled = false;
  anchor.parent?.add(mesh);
  return mesh;
}

export function createMantle(fitting: Fitting): HeroMantle | null {
  const { rig, anchor, physique } = fitting;
  const fit: Wardrobe | null = wardrobe(rig, anchor);
  if (fit === null) return null;
  const coat: SkinnedMesh = stitch(fitting, fit.coat, 'leather');
  const plates: SkinnedMesh = stitch(fitting, plate(fit, 'cloth', true), 'dark_steel');
  physique?.attach(coat);
  physique?.attach(plates);
  const lift: Spring = { value: 0, velocity: 0, target: 0 };
  const sway: Spring = { value: 0, velocity: 0, target: 0 };
  let long: boolean = true;
  let style: ArmourMaterial = 'cloth';
  let time: number = 0;
  let pulse: number = 0;
  let started: boolean = false;
  return {
    equip(next: ArmourMaterial, chest?: WearableDef): void {
      const coatFit: boolean = chest === undefined ? !fit.cut.mage : chest.skirtCut !== 'uniform';
      if (next === style && long === coatFit) return;
      long = coatFit;
      style = next;
      physique?.detach(plates);
      plates.geometry = plate(fit, next, long);
      physique?.attach(plates);
    },
    step(dt: number, gait: number, turn: number | null, reduced: boolean = false, acting: boolean = false, fallen: boolean = false): void {
      const weights: number[] | undefined = coat.morphTargetInfluences;
      if (weights === undefined) return;
      if (reduced || fallen) {
        lift.value = lift.velocity = sway.value = sway.velocity = pulse = 0;
        started = acting;
        weights[0] = weights[1] = 0;
        return;
      }
      if (dt <= 0) return;
      const f = SWING;
      const speed: number = Math.min(1, Math.abs(gait) / f.fullSpeed);
      const rotate: number = Math.max(-1, Math.min(1, (turn ?? 0) / (dt * f.turn)));
      const step: number = Math.min(f.maxStep, dt);
      time += step * (1 + speed);
      pulse = acting && !started ? 1 : pulse * Math.exp(-step * f.decay);
      started = acting;
      lift.target = Math.min(1, f.gait * speed + f.attack * pulse + (acting ? f.rest : 0) + f.wind * (1 + Math.sin(time * f.wave)));
      sway.target = f.swing * rotate + (f.wind + speed * f.gust) * Math.cos(time * f.wave) + f.recoil * pulse;
      stepSpring(lift, step);
      stepSpring(sway, step);
      weights[0] = lift.value;
      weights[1] = sway.value;
    },
    dispose(): void {
      physique?.detach(plates);
      physique?.detach(coat);
      coat.removeFromParent();
      plates.removeFromParent();
    },
  };
}
