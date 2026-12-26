import type { Texture } from 'three';
import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, FrontSide, Group, Mesh, MeshBasicMaterial, SRGBColorSpace } from 'three';
import { STORM_PICTURES } from '../cover/storm-cover.ts';
import type { BitmapTextures } from '../render/bitmap-texture.ts';
import { browserBitmaps, browserImageLoad, createBitmapTextures } from '../render/bitmap-texture.ts';
import type { StormRing } from './lobby-sets.ts';

export const LOBBY_STORM = {
  overlap: 1.5,
  arcSteps: 10,
  riseSteps: 6,
  sideFeather: 0.3,
  topFeather: 0.3,
  footFeather: 0.05,
  topShade: 0.55,
  nearShare: 0.965,
  nearShade: 0.82,
  turnRadians: 0.0035,
  glowSteps: 96,
  glowRise: 0.62,
  glowSag: 0.12,
  glowRest: 0.24,
  riftDegrees: 26,
  flashLift: 2.6,
} as const;

const DEGREES: number = Math.PI / 180;

export interface StormSheet {
  readonly positions: Float32Array;
  readonly uvs: Float32Array;
  readonly colors: Float32Array;
  readonly indices: readonly number[];
}

export interface LobbyStorm {
  readonly root: Group;
  readonly materials: readonly MeshBasicMaterial[];
  step(dt: number, still: boolean): void;
  thin(single: boolean): void;
  flash(amount: number): void;
}

export type StormPictures = readonly [left: Texture, right: Texture];

function feather(share: number, over: number): number {
  const t: number = Math.min(1, Math.max(0, share / over));
  return t * t * (3 - 2 * t);
}

export function cloudSheet(ring: StormRing, side: 'left' | 'right', radius: number): StormSheet {
  const { arcSteps, riseSteps, overlap, sideFeather, topFeather, footFeather, topShade } = LOBBY_STORM;
  const span: number = (360 / ring.panels) * overlap * DEGREES;
  const turn: number = side === 'left' ? 0 : 0.5;
  const positions: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  for (let panel: number = 0; panel < ring.panels; panel += 1) {
    const middle: number = ((panel + turn) / ring.panels) * Math.PI * 2;
    const from: number = positions.length / 3;
    for (let row: number = 0; row <= riseSteps; row += 1) {
      const up: number = row / riseSteps;
      for (let column: number = 0; column <= arcSteps; column += 1) {
        const along: number = column / arcSteps;
        const angle: number = middle + (along - 0.5) * span;
        positions.push(Math.sin(angle) * radius, ring.lift + up * ring.height, -Math.cos(angle) * radius);
        uvs.push(side === 'left' ? 1 - up : up, panel % 2 === 0 ? along : 1 - along);
        const shade: number = 1 - (1 - topShade) * up;
        const cover: number = feather(along, sideFeather) * feather(1 - along, sideFeather) * feather(1 - up, topFeather) * feather(up, footFeather);
        colors.push(shade, shade, shade, cover);
      }
    }
    for (let row: number = 0; row < riseSteps; row += 1) {
      for (let column: number = 0; column < arcSteps; column += 1) {
        const at: number = from + row * (arcSteps + 1) + column;
        indices.push(at, at + 1, at + arcSteps + 1, at + 1, at + arcSteps + 2, at + arcSteps + 1);
      }
    }
  }
  return { positions: new Float32Array(positions), uvs: new Float32Array(uvs), colors: new Float32Array(colors), indices };
}

export function riftShare(degrees: number, rifts: readonly number[]): number {
  const { glowRest, riftDegrees } = LOBBY_STORM;
  const lit: number = rifts.reduce((sum: number, rift: number): number => {
    const away: number = Math.abs(((((degrees - rift) % 360) + 540) % 360) - 180) / riftDegrees;
    return sum + Math.exp(-away * away);
  }, 0);
  return Math.min(1, glowRest + (1 - glowRest) * lit);
}

function glowSheet(ring: StormRing, radius: number): StormSheet {
  const { glowSteps, glowRise, glowSag, riseSteps } = LOBBY_STORM;
  const positions: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  for (let row: number = 0; row <= riseSteps; row += 1) {
    const up: number = row / riseSteps;
    const height: number = ring.lift + (up * (1 + glowSag) - glowSag) * ring.height * glowRise;
    for (let column: number = 0; column <= glowSteps; column += 1) {
      const degrees: number = (column / glowSteps) * 360;
      const angle: number = degrees * DEGREES;
      positions.push(Math.sin(angle) * radius, height, -Math.cos(angle) * radius);
      uvs.push(column / glowSteps, up);
      const light: number = riftShare(degrees, ring.rifts) * (1 - up) ** 2;
      colors.push(light, light, light, 1);
    }
  }
  for (let row: number = 0; row < riseSteps; row += 1) {
    for (let column: number = 0; column < glowSteps; column += 1) {
      const at: number = row * (glowSteps + 1) + column;
      indices.push(at, at + 1, at + glowSteps + 1, at + 1, at + glowSteps + 2, at + glowSteps + 1);
    }
  }
  return { positions: new Float32Array(positions), uvs: new Float32Array(uvs), colors: new Float32Array(colors), indices };
}

function geometryOf(sheet: StormSheet): BufferGeometry {
  const geometry: BufferGeometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(sheet.positions, 3));
  geometry.setAttribute('uv', new BufferAttribute(sheet.uvs, 2));
  geometry.setAttribute('color', new BufferAttribute(sheet.colors, 4));
  geometry.setIndex([...sheet.indices]);
  geometry.computeBoundingSphere();
  return geometry;
}

const bitmaps: BitmapTextures = createBitmapTextures(browserBitmaps(), browserImageLoad);

export function loadStormPicture(url: string): Promise<Texture | null> {
  return new Promise<Texture | null>((resolve: (picture: Texture | null) => void): void => {
    bitmaps.load(
      url,
      (picture: Texture): void => {
        picture.colorSpace = SRGBColorSpace;
        resolve(picture);
      },
      (): void => resolve(null),
    );
  });
}

export async function loadStormPictures(): Promise<StormPictures | null> {
  const [left, right] = await Promise.all([STORM_PICTURES.left, STORM_PICTURES.right].map((url: string): Promise<Texture | null> => loadStormPicture(url).catch((): null => null)));
  return left === undefined || left === null || right === undefined || right === null ? null : [left, right];
}

export function createLobbyStorm(ring: StormRing, pictures: StormPictures): LobbyStorm {
  const { nearShare, nearShade, turnRadians, flashLift } = LOBBY_STORM;
  const root: Group = new Group();
  const tint: Color = new Color(ring.color);
  const near: Color = tint.clone().multiplyScalar(nearShade);
  const made = (map: Texture | null, geometry: BufferGeometry, color: Color, order: number): Mesh<BufferGeometry, MeshBasicMaterial> => {
    const material: MeshBasicMaterial = new MeshBasicMaterial({ map, color: color.clone(), vertexColors: true, transparent: true, depthWrite: false, fog: false, side: FrontSide, ...(map === null ? { blending: AdditiveBlending } : {}) });
    const mesh: Mesh<BufferGeometry, MeshBasicMaterial> = new Mesh(geometry, material);
    mesh.renderOrder = order;
    root.add(mesh);
    return mesh;
  };
  const light: Color = new Color(ring.light);
  const glow: Mesh<BufferGeometry, MeshBasicMaterial> = made(null, geometryOf(glowSheet(ring, ring.radius)), light, -3);
  const far: Mesh<BufferGeometry, MeshBasicMaterial> = made(pictures[0], geometryOf(cloudSheet(ring, 'left', ring.radius)), tint, -2);
  const close: Mesh<BufferGeometry, MeshBasicMaterial> = made(pictures[1], geometryOf(cloudSheet(ring, 'right', ring.radius * nearShare)), near, -1);
  return {
    root,
    materials: [glow.material, far.material, close.material],
    step(dt: number, still: boolean): void {
      if (still) return;
      far.rotation.y += turnRadians * dt;
      close.rotation.y -= turnRadians * dt;
    },
    thin(single: boolean): void {
      close.visible = !single;
    },
    flash(amount: number): void {
      const lift: number = 1 + amount * flashLift;
      glow.material.color.copy(light).multiplyScalar(lift);
      far.material.color.copy(tint).multiplyScalar(lift);
      close.material.color.copy(near).multiplyScalar(lift);
    },
  };
}
