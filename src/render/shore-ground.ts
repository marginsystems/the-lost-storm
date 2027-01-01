import type { InterleavedBufferAttribute, IUniform, Texture } from 'three';
import { BufferAttribute, BufferGeometry, Color, CustomBlending, DataTexture, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshStandardMaterial, OneFactor, OneMinusSrcAlphaFactor, RepeatWrapping, RGBAFormat, Vector4 } from 'three';
import type { WebGLProgramParametersWithUniforms } from 'three';
import type { ShoreGroundDef, ShorePath, ShoreRoom } from '../../sim/content/story-types.ts';
import type { Content, SurfaceDef } from '../../sim/content/types.ts';
import { withoutMetal } from '../three-kit/no-metal.ts';
import { packLamps } from '../three-kit/packed-lamps.ts';
import type { SeaRuins } from './ruin-tide.ts';
import { createSeaRuins } from './ruin-tide.ts';
import type { FindLight } from './shore-find.ts';
import { createFindLight } from './shore-find.ts';
import type { ShoreMirror } from './shore-mirror.ts';
import { createShoreMirror } from './shore-mirror.ts';
import { createShoreShade } from './shore-shade.ts';
import type { ShoreShade } from './shore-shade.ts';
import { patchShoreGround, shoreGroundParts } from './shore-ground-shader.ts';
import type { ShoreGroundParts } from './shore-ground-shader.ts';
import type { LaidPicture, ShoreLevels } from './shore-levels.ts';
import { createShoreLevels } from './shore-levels.ts';
import { SHORE_SOLID_FROM } from './shore-sea-shader.ts';
import { surfaceMaterial } from './surfaces.ts';

export const SHORE_GROUND = {
  half: 74,
  from: -34,
  to: 122,
  bankCells: 26,
  flatCells: 6,
  rows: 62,
  lift: 0.015,
  order: { solid: 0.5, fading: 2 },
  name: 'shore-ground',
} as const;

export const SHORE_BANK = {
  apron: 1.5,
  height: 8.5,
  reach: 17,
  ridge: 0.34,
  ridgeAcross: 0.21,
  ridgeAlong: 0.17,
  ridgeFine: 0.47,
  fineShare: 0.4,
  seaFrom: -2,
  seaTo: 16,
  slopeStep: 0.05,
} as const;

export const SHORE_NOISE = {
  size: 128,
  cells: 4,
  octaves: 4,
  falloff: 0.55,
  slope: 0.11,
  seeds: [11, 47],
  hash: { a: 127.1, b: 311.7, c: 74.7, d: 43758.5453 },
} as const;

export const SHORE_COLOURS = {
  moss: '#3d4a2c',
  skyLow: '#36475f',
  skyHigh: '#9fb6cf',
  seaDeep: '#0b1a24',
  seaCrest: '#2c5a66',
  seaFoam: '#aebfcc',
  mirrorLow: '#1d232b',
  mirrorHigh: '#8b939c',
} as const;

const DEFAULT_ROAD = { wave: 0.11, start: 1, fadeIn: 5, fadeOut: 9, widthShare: 0.42 } as const;

function smoothstep(from: number, to: number, value: number): number {
  const t: number = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
}

export function bankHeight(x: number, z: number, room: ShoreRoom | null): number {
  if (room === null) return 0;
  const side: number = Math.max(0, Math.abs(x) - room.half - SHORE_BANK.apron);
  const back: number = Math.max(0, z - room.depth - SHORE_BANK.apron);
  const out: number = Math.hypot(side, back);
  if (out === 0) return 0;
  const ridge: number = Math.sin(x * SHORE_BANK.ridgeAcross + z * SHORE_BANK.ridgeAlong) * (1 - SHORE_BANK.fineShare) + Math.sin(z * SHORE_BANK.ridgeFine - x * SHORE_BANK.ridgeAlong) * SHORE_BANK.fineShare;
  const risen: number = SHORE_BANK.height * (1 - Math.exp(-out / SHORE_BANK.reach)) * (1 + SHORE_BANK.ridge * ridge);
  return risen * smoothstep(SHORE_BANK.seaFrom, SHORE_BANK.seaTo, z);
}

function between(from: number, to: number, cells: number): number[] {
  return Array.from({ length: cells }, (_: unknown, index: number): number => from + ((to - from) * index) / cells);
}

export function acrossLines(flat: number): number[] {
  const { half, bankCells, flatCells } = SHORE_GROUND;
  return [...between(-half, -flat, bankCells), ...between(-flat, flat, flatCells), ...between(flat, half, bankCells), half];
}

export function shoreGroundGeometry(room: ShoreRoom | null): BufferGeometry {
  const xs: readonly number[] = acrossLines(room === null ? SHORE_GROUND.half / 2 : room.half + SHORE_BANK.apron);
  const zs: readonly number[] = [...between(SHORE_GROUND.from, SHORE_GROUND.to, SHORE_GROUND.rows), SHORE_GROUND.to];
  const positions: number[] = [];
  const normals: number[] = [];
  const index: number[] = [];
  const step: number = SHORE_BANK.slopeStep;
  zs.forEach((z: number, row: number): void => {
    xs.forEach((x: number, column: number): void => {
      const acrossSlope: number = (bankHeight(x + step, z, room) - bankHeight(x - step, z, room)) / (2 * step);
      const alongSlope: number = (bankHeight(x, z + step, room) - bankHeight(x, z - step, room)) / (2 * step);
      const size: number = Math.hypot(acrossSlope, 1, alongSlope);
      positions.push(x, bankHeight(x, z, room), z);
      normals.push(-acrossSlope / size, 1 / size, -alongSlope / size);
      if (row + 1 >= zs.length || column + 1 >= xs.length) return;
      const at: number = row * xs.length + column;
      const next: number = at + xs.length;
      index.push(at, next, at + 1, at + 1, next, next + 1);
    });
  });
  const geometry: BufferGeometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3));
  geometry.setIndex(index);
  geometry.computeBoundingSphere();
  return geometry;
}

export interface GroundParts {
  readonly land: BufferGeometry;
  readonly edge: BufferGeometry;
}

export function splitGround(whole: BufferGeometry, solidFrom: number): GroundParts {
  const positions: BufferAttribute | InterleavedBufferAttribute = whole.getAttribute('position');
  const corners: readonly number[] = Array.from(whole.getIndex()?.array ?? []);
  const land: number[] = [];
  const edge: number[] = [];
  for (let at: number = 0; at < corners.length; at += 3) {
    const triangle: readonly number[] = corners.slice(at, at + 3);
    (triangle.every((corner: number): boolean => positions.getZ(corner) >= solidFrom) ? land : edge).push(...triangle);
  }
  const part = (index: number[]): BufferGeometry => {
    const geometry: BufferGeometry = new BufferGeometry();
    for (const name of ['position', 'normal']) geometry.setAttribute(name, whole.getAttribute(name));
    geometry.setIndex(index);
    geometry.computeBoundingSphere();
    return geometry;
  };
  return { land: part(land), edge: part(edge) };
}

function lattice(x: number, y: number, cells: number, seed: number): number {
  const wrappedX: number = ((x % cells) + cells) % cells;
  const wrappedY: number = ((y % cells) + cells) % cells;
  const value: number = Math.sin(wrappedX * SHORE_NOISE.hash.a + wrappedY * SHORE_NOISE.hash.b + seed * SHORE_NOISE.hash.c + cells) * SHORE_NOISE.hash.d;
  return value - Math.floor(value);
}

function tiled(u: number, v: number, seed: number): number {
  let total: number = 0;
  let weight: number = 1;
  let sum: number = 0;
  let cells: number = SHORE_NOISE.cells;
  for (let octave: number = 0; octave < SHORE_NOISE.octaves; octave += 1) {
    const x: number = u * cells;
    const y: number = v * cells;
    const cellX: number = Math.floor(x);
    const cellY: number = Math.floor(y);
    const mixX: number = smoothstep(0, 1, x - cellX);
    const mixY: number = smoothstep(0, 1, y - cellY);
    const low: number = lattice(cellX, cellY, cells, seed) * (1 - mixX) + lattice(cellX + 1, cellY, cells, seed) * mixX;
    const high: number = lattice(cellX, cellY + 1, cells, seed) * (1 - mixX) + lattice(cellX + 1, cellY + 1, cells, seed) * mixX;
    total += (low * (1 - mixY) + high * mixY) * weight;
    sum += weight;
    weight *= SHORE_NOISE.falloff;
    cells *= 2;
  }
  return total / sum;
}

function stretched(field: Float32Array): Float32Array {
  let least: number = Infinity;
  let most: number = -Infinity;
  for (const value of field) {
    least = Math.min(least, value);
    most = Math.max(most, value);
  }
  return field.map((value: number): number => (value - least) / (most - least));
}

export function shoreNoisePixels(): Uint8Array {
  const size: number = SHORE_NOISE.size;
  const [first, second]: Float32Array[] = SHORE_NOISE.seeds.map((seed: number): Float32Array => {
    const field: Float32Array = new Float32Array(size * size);
    for (let y: number = 0; y < size; y += 1) for (let x: number = 0; x < size; x += 1) field[y * size + x] = tiled(x / size, y / size, seed);
    return stretched(field);
  });
  const pixels: Uint8Array = new Uint8Array(size * size * 4);
  if (first === undefined || second === undefined) return pixels;
  const at = (x: number, y: number): number => first[((y + size) % size) * size + ((x + size) % size)] ?? 0;
  const leaning = (rise: number): number => Math.round(Math.min(1, Math.max(0, 0.5 + (rise * 0.5) / SHORE_NOISE.slope)) * 255);
  for (let y: number = 0; y < size; y += 1) {
    for (let x: number = 0; x < size; x += 1) {
      const slot: number = y * size + x;
      pixels[slot * 4] = Math.round(at(x, y) * 255);
      pixels[slot * 4 + 1] = Math.round((second[slot] ?? 0) * 255);
      pixels[slot * 4 + 2] = leaning(at(x + 1, y) - at(x - 1, y));
      pixels[slot * 4 + 3] = leaning(at(x, y + 1) - at(x, y - 1));
    }
  }
  return pixels;
}

function noiseTexture(): DataTexture {
  const texture: DataTexture = new DataTexture(shoreNoisePixels(), SHORE_NOISE.size, SHORE_NOISE.size, RGBAFormat);
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

export class ShoreGroundMaterial extends MeshStandardMaterial {
  readonly uniforms: Readonly<Record<string, IUniform>>;

  constructor(uniforms: Readonly<Record<string, IUniform>>) {
    super({ name: SHORE_GROUND.name, blending: CustomBlending, blendSrcAlpha: OneFactor, blendDstAlpha: OneMinusSrcAlphaFactor, metalness: 0 });
    this.uniforms = uniforms;
  }

  get fine(): boolean {
    return this.defines !== undefined && 'SHORE_FINE' in this.defines;
  }

  setFine(fine: boolean): void {
    if (fine === this.fine) return;
    const { SHORE_FINE: _dropped, ...rest }: Record<string, unknown> = this.defines ?? {};
    this.defines = fine ? { ...rest, SHORE_FINE: '' } : rest;
    this.needsUpdate = true;
  }
}

export function landOrder(share: number): number {
  return share < 1 ? SHORE_GROUND.order.fading : SHORE_GROUND.order.solid;
}

export interface ShoreGround {
  readonly mesh: Mesh;
  readonly edge: Mesh;
  readonly material: ShoreGroundMaterial;
  readonly shade: ShoreShade;
  readonly mirror: ShoreMirror;
  readonly noise: DataTexture;
  readonly find: FindLight;
  readonly ruins: SeaRuins;
  update(time: number): void;
  show(share: number): void;
  setFine(fine: boolean): void;
  dispose(): void;
}

function surfaceOf(content: Content, id: string): SurfaceDef {
  const def: SurfaceDef | undefined = content.surfaces.get(id);
  if (def === undefined) throw new Error(`the shore names no known surface ${id}`);
  return def;
}

interface GroundMaps {
  readonly def: SurfaceDef;
  readonly colour: Texture | null;
  readonly normal: Texture | null;
}

function mapsOf(content: Content, id: string): GroundMaps {
  const def: SurfaceDef = surfaceOf(content, id);
  const made: MeshStandardMaterial = surfaceMaterial(def, 'solid');
  return { def, colour: made.map, normal: made.normalMap };
}

export function createShoreGround(content: Content, rules: ShoreGroundDef, path: ShorePath | null, room: ShoreRoom | null, phone: boolean): ShoreGround {
  const sand: GroundMaps = mapsOf(content, rules.sand);
  const pebbles: GroundMaps = mapsOf(content, rules.pebbles);
  const shelf: GroundMaps = mapsOf(content, rules.shelf);
  const road: GroundMaps = mapsOf(content, path?.surface ?? rules.shelf);
  const noise: DataTexture = noiseTexture();
  const time: IUniform<number> = { value: 0 };
  const shown: IUniform<number> = { value: 0 };
  const find: FindLight = createFindLight();
  const ruins: SeaRuins = createSeaRuins();
  const shade: ShoreShade = createShoreShade(phone);
  const mirror: ShoreMirror = createShoreMirror(phone);
  const length: number = path?.length ?? 0;
  const laid: readonly GroundMaps[] = [sand, pebbles, shelf, road];
  const levels: ShoreLevels = createShoreLevels(
    laid.map(({ def, colour }: GroundMaps): LaidPicture => ({ texture: colour, metres: def.metres })),
    laid.map(({ def, normal }: GroundMaps): LaidPicture => ({ texture: normal, metres: def.metres })),
  );
  const uniforms: Record<string, IUniform> = {
    uShoreNoise: { value: noise },
    uSandColor: { value: sand.colour },
    uSandNormal: { value: sand.normal },
    uPebbleColor: { value: pebbles.colour },
    uPebbleNormal: { value: pebbles.normal },
    uShelfColor: { value: shelf.colour },
    uShelfNormal: { value: shelf.normal },
    uRoadColor: { value: road.colour },
    uRoadNormal: { value: road.normal },
    uShoreTile: { value: new Vector4(1 / sand.def.metres, 1 / pebbles.def.metres, 1 / shelf.def.metres, 1 / road.def.metres) },
    uColourLevel: levels.colour,
    uBumpLevel: levels.bump,
    uSandTint: { value: new Color(sand.def.tint) },
    uPebbleTint: { value: new Color(pebbles.def.tint) },
    uShelfTint: { value: new Color(shelf.def.tint) },
    uRoadTint: { value: new Color(road.def.tint) },
    uMossTint: { value: new Color(SHORE_COLOURS.moss) },
    uSkyLow: { value: new Color(SHORE_COLOURS.skyLow) },
    uSkyHigh: { value: new Color(SHORE_COLOURS.skyHigh) },
    uSeaDeep: { value: new Color(SHORE_COLOURS.seaDeep) },
    uSeaCrest: { value: new Color(SHORE_COLOURS.seaCrest) },
    uSeaFoam: { value: new Color(SHORE_COLOURS.seaFoam) },
    uRoad: { value: new Vector4(path?.sway ?? 0, DEFAULT_ROAD.wave, (path?.width ?? 0) * DEFAULT_ROAD.widthShare, DEFAULT_ROAD.start) },
    uRoadEnds: { value: new Vector4(DEFAULT_ROAD.start, DEFAULT_ROAD.start + DEFAULT_ROAD.fadeIn, DEFAULT_ROAD.start + length - DEFAULT_ROAD.fadeOut, DEFAULT_ROAD.start + length) },
    uShoreTime: time,
    uShoreFind: { value: find.shown },
    uRuinAt: ruins.at,
    uRuinWide: ruins.wide,
    uRuinShown: ruins.shown,
    ...shade.uniforms,
    ...mirror.uniforms,
    uMirrorLow: { value: new Color(SHORE_COLOURS.mirrorLow) },
    uMirrorHigh: { value: new Color(SHORE_COLOURS.mirrorHigh) },
    uShadeShown: shown,
  };
  const parts: ShoreGroundParts = shoreGroundParts();
  const material: ShoreGroundMaterial = new ShoreGroundMaterial(uniforms);
  material.setFine(!phone);
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms): void => {
    Object.assign(shader.uniforms, uniforms);
    patchShoreGround(shader, parts);
    packLamps(shader);
  };
  material.customProgramCacheKey = (): string => SHORE_GROUND.name;
  withoutMetal(material);
  const { land, edge: rim }: GroundParts = splitGround(shoreGroundGeometry(room), SHORE_SOLID_FROM);
  const mesh: Mesh = new Mesh(land, material);
  const edge: Mesh = new Mesh(rim, material);
  mesh.add(edge);
  mesh.name = SHORE_GROUND.name;
  mesh.position.y = SHORE_GROUND.lift;
  mesh.renderOrder = landOrder(0);
  edge.renderOrder = SHORE_GROUND.order.fading;
  mesh.receiveShadow = true;
  edge.receiveShadow = true;
  return {
    mesh,
    edge,
    material,
    shade,
    mirror,
    noise,
    find,
    ruins,
    show(share: number): void {
      material.opacity = share;
      shown.value = share * share;
      mesh.renderOrder = landOrder(share);
    },
    setFine(fine: boolean): void {
      material.setFine(fine && !phone);
    },
    update(now: number): void {
      time.value = now;
      levels.refresh();
    },
    dispose(): void {
      mesh.removeFromParent();
      land.dispose();
      rim.dispose();
      material.dispose();
      noise.dispose();
      shade.dispose();
      mirror.dispose();
    },
  };
}
