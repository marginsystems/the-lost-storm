import type { Accessor, Document, Material, Node, Primitive, Skin, Texture } from '@gltf-transform/core';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { prune, reorder } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';
import { each, fields, text, textList } from '../sim/content/read.ts';

const WARDROBE = {
  source: 'public/models/wear/mage/default.glb',
  mageBody: 'public/models/characters/dawn-mage.glb',
  rangerSource: 'public/models/wear/woman/ranger.glb',
  blenderScript: 'blender/build_mage_armor.py',
  model: 'models/wear/mage/wardrobe.glb',
  definitions: 'data/wearables.json',
  textureSize: 128,
} as const;

type MaterialKind = 'cloth' | 'leather' | 'mail' | 'plate' | 'trim' | 'under' | 'skin';

interface MaterialRecipe {
  readonly metalness: number;
  readonly roughness: number;
  readonly normalStrength: number;
}

const RECIPES: Readonly<Record<MaterialKind, MaterialRecipe>> = {
  cloth: { metalness: 0, roughness: 0.88, normalStrength: 0.18 },
  leather: { metalness: 0, roughness: 0.62, normalStrength: 0.2 },
  mail: { metalness: 0.36, roughness: 0.56, normalStrength: 0.48 },
  plate: { metalness: 0.44, roughness: 0.5, normalStrength: 0.24 },
  trim: { metalness: 0.72, roughness: 0.38, normalStrength: 0.2 },
  under: { metalness: 0, roughness: 0.84, normalStrength: 0.1 },
  skin: { metalness: 0, roughness: 0.88, normalStrength: 0 },
};

const MATERIAL_KINDS: readonly MaterialKind[] = ['cloth', 'leather', 'mail', 'plate', 'trim', 'under', 'skin'];

const TEXTURES = {
  hash: { x: 127.1, y: 311.7, seed: 74.7, scale: 43758.5453123 },
  voronoi: { minDist: 9, jitterBase: 0.15, jitterSpan: 0.7, seedOffset: 19, edgeScale: 1.45 },
  ring: { count: 26, xScale: 1.05, yScale: 1.25, radius: 0.37, thickness: 0.145, tiltBase: 0.85, tiltAmp: 0.15, tiltX: 3.1, tiltY: 2.1 },
  cloth: { freq: 64, weaveBase: 0.5, weaveAmp: 0.08, slubLowCells: 8, slubLowSeed: 3, slubLowWeight: 0.16, slubHighCells: 24, slubHighSeed: 7, slubHighWeight: 0.1, weaveWeight: 0.74, shadeBase: 0.91, shadeSpan: 0.07 },
  leather: { pebbleCells: 48, pebbleSeed: 11, pebbleWeight: 0.24, fineCells: 64, fineSeed: 23, fineWeight: 0.52, creaseCells: 12, creaseSeed: 31, creaseWeight: 0.24, shadeBase: 0.89, shadeSpan: 0.08 },
  mail: { glintCells: 32, glintSeed: 41, glintWeight: 0.14, ringWeight: 0.86, shadeBase: 0.72, shadeRing: 0.24, shadeGlint: 0.16 },
  plate: { brushCellsX: 32, brushCellsY: 8, brushSeed: 53, brushWeight: 0.65, midCells: 16, midSeed: 59, midWeight: 0.25, hammerCells: 8, hammerSeed: 61, hammerWeight: 0.1, shadeBase: 0.88, shadeSpan: 0.1 },
  trim: { sheenCellsX: 12, sheenCellsY: 24, sheenSeed: 71, sheenWeight: 0.65, fineCells: 12, fineSeed: 79, fineWeight: 0.35, shadeBase: 0.9, shadeSpan: 0.09 },
  under: { freq: 84, ribAmp: 0.08, weaveCells: 32, weaveSeed: 83, weaveWeight: 0.2, ribWeight: 0.8, shadeBase: 0.88, shadeSpan: 0.05 },
  skin: { r: 255, g: 249, b: 242 },
  png: { wideIndexFrom: 65535, maxByte: 255, crcPoly: 0xedb88320, crcInit: 0xffffffff, deflateLevel: 9 },
} as const;

function required<T>(value: T | null | undefined, label: string): T {
  if (value === null || value === undefined) throw new Error(`Missing ${label}`);
  return value;
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function hash2(ix: number, iy: number, periodX: number, periodY: number, seed: number): number {
  const px: number = ((ix % periodX) + periodX) % periodX;
  const py: number = ((iy % periodY) + periodY) % periodY;
  const n: number = Math.sin(px * TEXTURES.hash.x + py * TEXTURES.hash.y + seed * TEXTURES.hash.seed) * TEXTURES.hash.scale;
  return n - Math.floor(n);
}

function tileNoise(u: number, v: number, cellsX: number, cellsY: number, seed: number): number {
  const x: number = u * cellsX;
  const y: number = v * cellsY;
  const x0: number = Math.floor(x);
  const y0: number = Math.floor(y);
  const fx: number = x - x0;
  const fy: number = y - y0;
  const sx: number = fx * fx * (3 - 2 * fx);
  const sy: number = fy * fy * (3 - 2 * fy);
  const a: number = hash2(x0, y0, cellsX, cellsY, seed);
  const b: number = hash2(x0 + 1, y0, cellsX, cellsY, seed);
  const c: number = hash2(x0, y0 + 1, cellsX, cellsY, seed);
  const d: number = hash2(x0 + 1, y0 + 1, cellsX, cellsY, seed);
  return (a + (b - a) * sx) * (1 - sy) + (c + (d - c) * sx) * sy;
}

function tileVoronoi(u: number, v: number, cells: number, seed: number): number {
  const x: number = u * cells;
  const y: number = v * cells;
  const gx: number = Math.floor(x);
  const gy: number = Math.floor(y);
  let d1: number = TEXTURES.voronoi.minDist;
  let d2: number = TEXTURES.voronoi.minDist;
  for (let dy: number = -1; dy <= 1; dy += 1) {
    for (let dx: number = -1; dx <= 1; dx += 1) {
      const cx: number = gx + dx;
      const cy: number = gy + dy;
      const px: number = cx + TEXTURES.voronoi.jitterBase + TEXTURES.voronoi.jitterSpan * hash2(cx, cy, cells, cells, seed);
      const py: number = cy + TEXTURES.voronoi.jitterBase + TEXTURES.voronoi.jitterSpan * hash2(cx, cy, cells, cells, seed + TEXTURES.voronoi.seedOffset);
      const dist: number = Math.hypot(x - px, y - py);
      if (dist < d1) {
        d2 = d1;
        d1 = dist;
      } else if (dist < d2) {
        d2 = dist;
      }
    }
  }
  return clamp01((d2 - d1) * TEXTURES.voronoi.edgeScale);
}

function sampleRing(u: number, v: number, count: number): number {
  const gx: number = u * count;
  const gy: number = v * count;
  let best: number = 0;
  for (let oy: number = -1; oy <= 1; oy += 1) {
    for (let ox: number = -1; ox <= 1; ox += 1) {
      const iy: number = Math.floor(gy) + oy;
      const stagger: number = (((iy % 2) + 2) % 2) * 0.5;
      const ix: number = Math.floor(gx - stagger) + ox;
      const cx: number = ix + stagger + 0.5;
      const cy: number = iy + 0.5;
      const dx: number = (gx - cx) * TEXTURES.ring.xScale;
      const dy: number = (gy - cy) * TEXTURES.ring.yScale;
      const radius: number = Math.hypot(dx, dy);
      const ringDist: number = Math.abs(radius - TEXTURES.ring.radius);
      if (ringDist < TEXTURES.ring.thickness) {
        const arc: number = Math.sqrt(Math.max(0, 1 - (ringDist / TEXTURES.ring.thickness) ** 2));
        const tilt: number = TEXTURES.ring.tiltBase + TEXTURES.ring.tiltAmp * Math.sin(dx * TEXTURES.ring.tiltX + dy * TEXTURES.ring.tiltY);
        best = Math.max(best, arc * tilt);
      }
    }
  }
  return best;
}

interface Sample {
  readonly height: number;
  readonly shade: number;
}

function sampleSurface(kind: MaterialKind, u: number, v: number): Sample {
  switch (kind) {
    case 'cloth': {
      const cfg = TEXTURES.cloth;
      const warp: number = Math.sin(u * Math.PI * cfg.freq);
      const weft: number = Math.sin(v * Math.PI * cfg.freq);
      const weave: number = cfg.weaveBase + cfg.weaveAmp * warp * weft;
      const slub: number = tileNoise(u, v, cfg.slubLowCells, cfg.slubLowCells, cfg.slubLowSeed) * cfg.slubLowWeight
        + tileNoise(u, v, cfg.slubHighCells, cfg.slubHighCells, cfg.slubHighSeed) * cfg.slubHighWeight;
      const height: number = clamp01(weave * cfg.weaveWeight + slub);
      return { height, shade: cfg.shadeBase + cfg.shadeSpan * height };
    }
    case 'leather': {
      const cfg = TEXTURES.leather;
      const pebble: number = tileVoronoi(u, v, cfg.pebbleCells, cfg.pebbleSeed);
      const fine: number = tileNoise(u, v, cfg.fineCells, cfg.fineCells, cfg.fineSeed);
      const crease: number = tileNoise(u, v, cfg.creaseCells, cfg.creaseCells, cfg.creaseSeed);
      const height: number = clamp01(pebble * cfg.pebbleWeight + fine * cfg.fineWeight + crease * cfg.creaseWeight);
      return { height, shade: cfg.shadeBase + cfg.shadeSpan * height };
    }
    case 'mail': {
      const cfg = TEXTURES.mail;
      const ring: number = sampleRing(u, v, TEXTURES.ring.count);
      const glint: number = tileNoise(u, v, cfg.glintCells, cfg.glintCells, cfg.glintSeed) * cfg.glintWeight;
      const height: number = clamp01(ring * cfg.ringWeight + glint);
      return { height, shade: cfg.shadeBase + cfg.shadeRing * ring + glint * cfg.shadeGlint };
    }
    case 'plate': {
      const cfg = TEXTURES.plate;
      const brush: number = tileNoise(u, v, cfg.brushCellsX, cfg.brushCellsY, cfg.brushSeed) * cfg.brushWeight
        + tileNoise(u, v, cfg.midCells, cfg.midCells, cfg.midSeed) * cfg.midWeight;
      const hammer: number = tileNoise(u, v, cfg.hammerCells, cfg.hammerCells, cfg.hammerSeed) * cfg.hammerWeight;
      const height: number = clamp01(brush + hammer);
      return { height, shade: cfg.shadeBase + cfg.shadeSpan * height };
    }
    case 'trim': {
      const cfg = TEXTURES.trim;
      const sheen: number = tileNoise(u, v, cfg.sheenCellsX, cfg.sheenCellsY, cfg.sheenSeed) * cfg.sheenWeight
        + tileNoise(u, v, cfg.fineCells, cfg.fineCells, cfg.fineSeed) * cfg.fineWeight;
      const height: number = clamp01(sheen);
      return { height, shade: cfg.shadeBase + cfg.shadeSpan * height };
    }
    case 'under': {
      const cfg = TEXTURES.under;
      const rib: number = 0.5 + cfg.ribAmp * Math.sin(u * Math.PI * cfg.freq) * Math.sin(v * Math.PI * cfg.freq);
      const weave: number = tileNoise(u, v, cfg.weaveCells, cfg.weaveCells, cfg.weaveSeed) * cfg.weaveWeight;
      const height: number = clamp01(rib * cfg.ribWeight + weave);
      return { height, shade: cfg.shadeBase + cfg.shadeSpan * height };
    }
    case 'skin':
      return { height: 0.5, shade: 1 };
  }
  throw new Error('Unknown Mage material kind');
}

const CRC_TABLE: Uint32Array = (() => {
  const table: Uint32Array = new Uint32Array(256);
  for (let i: number = 0; i < 256; i += 1) {
    let c: number = i;
    for (let k: number = 0; k < 8; k += 1) c = (c & 1) !== 0 ? TEXTURES.png.crcPoly ^ (c >>> 1) : c >>> 1;
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c: number = TEXTURES.png.crcInit;
  for (let i: number = 0; i < bytes.length; i += 1) {
    const byte: number = bytes[i] ?? 0;
    c = (CRC_TABLE[(c ^ byte) & TEXTURES.png.maxByte] ?? 0) ^ (c >>> 8);
  }
  return (c ^ TEXTURES.png.crcInit) >>> 0;
}

function pngChunk(kind: string, data: Uint8Array): Uint8Array {
  const out: Uint8Array = new Uint8Array(12 + data.length);
  const view: DataView = new DataView(out.buffer);
  view.setUint32(0, data.length, false);
  for (let i: number = 0; i < 4; i += 1) out[4 + i] = kind.charCodeAt(i);
  out.set(data, 8);
  view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)), false);
  return out;
}

function encodePng(width: number, height: number, rgba: Uint8Array): Uint8Array {
  const stride: number = width * 4 + 1;
  const raw: Uint8Array = new Uint8Array(stride * height);
  for (let y: number = 0; y < height; y += 1) {
    raw[y * stride] = 0;
    raw.set(rgba.subarray(y * width * 4, (y + 1) * width * 4), y * stride + 1);
  }
  const ihdr: Uint8Array = new Uint8Array(13);
  const ihdrView: DataView = new DataView(ihdr.buffer);
  ihdrView.setUint32(0, width, false);
  ihdrView.setUint32(4, height, false);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const signature: Uint8Array = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const chunks: readonly Uint8Array[] = [
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(raw, { level: TEXTURES.png.deflateLevel })),
    pngChunk('IEND', new Uint8Array(0)),
  ];
  const total: number = chunks.reduce((sum: number, part: Uint8Array): number => sum + part.length, 0);
  const png: Uint8Array = new Uint8Array(total);
  let offset: number = 0;
  for (const part of chunks) {
    png.set(part, offset);
    offset += part.length;
  }
  return png;
}

function buildMaterialTextures(document: Document, kind: MaterialKind): { readonly color: Texture; readonly normal: Texture } {
  const size: number = WARDROBE.textureSize;
  const heights: Float32Array = new Float32Array(size * size);
  const albedo: Uint8Array = new Uint8Array(size * size * 4);
  for (let y: number = 0; y < size; y += 1) {
    for (let x: number = 0; x < size; x += 1) {
      const sample: Sample = sampleSurface(kind, x / size, y / size);
      heights[y * size + x] = sample.height;
      const lum: number = Math.round(clamp01(sample.shade) * TEXTURES.png.maxByte);
      const at: number = (y * size + x) * 4;
      albedo[at] = lum;
      albedo[at + 1] = lum;
      albedo[at + 2] = lum;
      albedo[at + 3] = TEXTURES.png.maxByte;
    }
  }
  const strength: number = RECIPES[kind].normalStrength;
  const normals: Uint8Array = new Uint8Array(size * size * 4);
  for (let y: number = 0; y < size; y += 1) {
    const ym: number = (y - 1 + size) % size;
    const yp: number = (y + 1) % size;
    for (let x: number = 0; x < size; x += 1) {
      const xm: number = (x - 1 + size) % size;
      const xp: number = (x + 1) % size;
      const dx: number = ((heights[y * size + xp] ?? 0) - (heights[y * size + xm] ?? 0)) * strength;
      const dy: number = ((heights[yp * size + x] ?? 0) - (heights[ym * size + x] ?? 0)) * strength;
      const inv: number = 1 / Math.hypot(-dx, -dy, 1);
      const at: number = (y * size + x) * 4;
      normals[at] = Math.round(((-dx * inv) * 0.5 + 0.5) * TEXTURES.png.maxByte);
      normals[at + 1] = Math.round(((-dy * inv) * 0.5 + 0.5) * TEXTURES.png.maxByte);
      normals[at + 2] = Math.round((inv * 0.5 + 0.5) * TEXTURES.png.maxByte);
      normals[at + 3] = TEXTURES.png.maxByte;
    }
  }
  const color: Texture = document.createTexture(`mage_${kind}_color`).setImage(encodePng(size, size, albedo)).setMimeType('image/png');
  const normal: Texture = document.createTexture(`mage_${kind}_normal`).setImage(encodePng(size, size, normals)).setMimeType('image/png');
  return { color, normal };
}

function buildSkinTexture(document: Document): Texture {
  const size: number = 8;
  const rgba: Uint8Array = new Uint8Array(size * size * 4);
  for (let i: number = 0; i < size * size; i += 1) {
    rgba[i * 4] = TEXTURES.skin.r;
    rgba[i * 4 + 1] = TEXTURES.skin.g;
    rgba[i * 4 + 2] = TEXTURES.skin.b;
    rgba[i * 4 + 3] = TEXTURES.png.maxByte;
  }
  return document.createTexture('mage_skin_color').setImage(encodePng(size, size, rgba)).setMimeType('image/png');
}

function buildMaterials(document: Document): ReadonlyMap<MaterialKind, Material> {
  const materials: Map<MaterialKind, Material> = new Map<MaterialKind, Material>();
  for (const kind of MATERIAL_KINDS) {
    const recipe: MaterialRecipe = RECIPES[kind];
    if (kind === 'skin') {
      const material: Material = document
        .createMaterial('skin')
        .setBaseColorFactor([1, 1, 1, 1])
        .setMetallicFactor(0)
        .setRoughnessFactor(recipe.roughness)
        .setBaseColorTexture(buildSkinTexture(document));
      materials.set(kind, material);
      continue;
    }
    const textures = buildMaterialTextures(document, kind);
    const material: Material = document
      .createMaterial(kind)
      .setBaseColorFactor([1, 1, 1, 1])
      .setMetallicFactor(recipe.metalness)
      .setRoughnessFactor(recipe.roughness)
      .setBaseColorTexture(textures.color)
      .setNormalTexture(textures.normal)
      .setNormalScale(1);
    materials.set(kind, material);
  }
  return materials;
}

function materialKindOf(name: string): MaterialKind {
  for (const kind of MATERIAL_KINDS) {
    if (name === kind || name.startsWith(`${kind}.`)) return kind;
  }
  throw new Error(`Unexpected Mage armor material name: ${name}`);
}

function copyIndices(document: Document, source: Accessor): Accessor {
  const count: number = source.getCount();
  const values: number[] = [];
  let maxIndex: number = 0;
  for (let i: number = 0; i < count; i += 1) {
    const value: number = source.getScalar(i);
    values.push(value);
    if (value > maxIndex) maxIndex = value;
  }
  const copied: Uint16Array | Uint32Array = maxIndex > TEXTURES.png.wideIndexFrom ? Uint32Array.from(values) : Uint16Array.from(values);
  return document.createAccessor().setType('SCALAR').setArray(copied);
}

function copyPositions(document: Document, source: Accessor, clampFloor: boolean): Accessor {
  const count: number = source.getCount();
  const raw: Float32Array = new Float32Array(count * 3);
  const item: number[] = [0, 0, 0];
  for (let i: number = 0; i < count; i += 1) {
    source.getElement(i, item);
    raw[i * 3] = item[0] ?? 0;
    raw[i * 3 + 1] = clampFloor ? Math.max(0, item[1] ?? 0) : (item[1] ?? 0);
    raw[i * 3 + 2] = item[2] ?? 0;
  }
  return document.createAccessor().setType('VEC3').setArray(raw);
}

function copyVecAccessor(document: Document, source: Accessor, type: 'VEC2' | 'VEC3' | 'VEC4'): Accessor {
  const width: number = type === 'VEC2' ? 2 : type === 'VEC3' ? 3 : 4;
  const count: number = source.getCount();
  const raw: Float32Array = new Float32Array(count * width);
  const item: number[] = Array.from({ length: width }, (): number => 0);
  for (let i: number = 0; i < count; i += 1) {
    source.getElement(i, item);
    for (let k: number = 0; k < width; k += 1) raw[i * width + k] = item[k] ?? 0;
  }
  return document.createAccessor().setType(type).setArray(raw);
}

function remapJoints(document: Document, joints: Accessor, weights: Accessor, sourceSkin: Skin, targetJointMap: ReadonlyMap<string, number>, pieceName: string): Accessor {
  const sourceNames: readonly string[] = sourceSkin.listJoints().map((joint: Node): string => joint.getName());
  const remap: readonly number[] = sourceNames.map((name: string): number => targetJointMap.get(name) ?? -1);
  const count: number = joints.getCount();
  const out: Uint16Array = new Uint16Array(count * 4);
  const jv: number[] = [0, 0, 0, 0];
  const wv: number[] = [0, 0, 0, 0];
  for (let i: number = 0; i < count; i += 1) {
    joints.getElement(i, jv);
    weights.getElement(i, wv);
    for (let slot: number = 0; slot < 4; slot += 1) {
      const from: number = jv[slot] ?? 0;
      const to: number = remap[from] ?? -1;
      if (to >= 0) {
        out[i * 4 + slot] = to;
      } else if ((wv[slot] ?? 0) > 0) {
        throw new Error(`${pieceName} references unknown joint "${sourceNames[from] ?? String(from)}"`);
      }
    }
  }
  return document.createAccessor().setType('VEC4').setArray(out);
}

function copyPiece(
  document: Document,
  targetSkin: Skin,
  targetJointMap: ReadonlyMap<string, number>,
  materials: ReadonlyMap<MaterialKind, Material>,
  sourceNode: Node,
): void {
  const pieceName: string = sourceNode.getName();
  const sourceMesh = required(sourceNode.getMesh(), `${pieceName} mesh`);
  const sourceSkin = required(sourceNode.getSkin(), `${pieceName} skin`);
  const targetMesh = document.createMesh(pieceName);
  const clampFloor: boolean = pieceName.includes('Boots');
  for (const sourcePrim of sourceMesh.listPrimitives()) {
    const pos = required(sourcePrim.getAttribute('POSITION'), `${pieceName} POSITION`);
    const norm = required(sourcePrim.getAttribute('NORMAL'), `${pieceName} NORMAL`);
    const uv = required(sourcePrim.getAttribute('TEXCOORD_0'), `${pieceName} TEXCOORD_0`);
    const joints = required(sourcePrim.getAttribute('JOINTS_0'), `${pieceName} JOINTS_0`);
    const weights = required(sourcePrim.getAttribute('WEIGHTS_0'), `${pieceName} WEIGHTS_0`);
    const kind: MaterialKind = materialKindOf(sourcePrim.getMaterial()?.getName() ?? '');
    const prim: Primitive = document
      .createPrimitive()
      .setAttribute('POSITION', copyPositions(document, pos, clampFloor))
      .setAttribute('NORMAL', copyVecAccessor(document, norm, 'VEC3'))
      .setAttribute('TEXCOORD_0', copyVecAccessor(document, uv, 'VEC2'))
      .setAttribute('JOINTS_0', remapJoints(document, joints, weights, sourceSkin, targetJointMap, pieceName))
      .setAttribute('WEIGHTS_0', copyVecAccessor(document, weights, 'VEC4'))
      .setMaterial(required(materials.get(kind), kind));
    const idx = sourcePrim.getIndices();
    if (idx !== null) prim.setIndices(copyIndices(document, idx));
    targetMesh.addPrimitive(prim);
  }
  const scene = required(document.getRoot().listScenes()[0], 'wardrobe scene');
  scene.addChild(document.createNode(pieceName).setMesh(targetMesh).setSkin(targetSkin));
}

function checkPieces(document: Document): void {
  const meshes: ReadonlySet<string> = new Set<string>(
    document
      .getRoot()
      .listNodes()
      .filter((node: Node): boolean => node.getMesh() !== null)
      .map((node: Node): string => node.getName()),
  );
  const raw: unknown = JSON.parse(readFileSync(WARDROBE.definitions, 'utf8'));
  for (const def of each(raw, WARDROBE.definitions, fields)) {
    const id: string = text(def, 'id', WARDROBE.definitions);
    if (text(def, 'model', id) !== WARDROBE.model) continue;
    const pieces: readonly string[] = textList(def, 'pieces', id);
    const absent: readonly string[] = pieces.filter((piece: string): boolean => !meshes.has(piece));
    if (pieces.length === 0) throw new Error(`${id} does not name any Mage wardrobe pieces`);
    if (absent.length > 0) throw new Error(`${id} refers to missing Mage wardrobe pieces: ${absent.join(', ')}`);
  }
}

function findBlender(): string {
  const fromEnv: string | undefined = process.env['BLENDER'];
  if (fromEnv !== undefined && fromEnv !== '') return fromEnv;
  const macApp: string = '/Applications/Blender.app/Contents/MacOS/Blender';
  return existsSync(macApp) ? macApp : 'blender';
}

async function generateRawWithBlender(io: NodeIO, outPath: string): Promise<void> {
  const workDir: string = mkdtempSync(join(tmpdir(), 'mage-wardrobe-'));
  try {
    const plainIo: NodeIO = new NodeIO().registerExtensions(ALL_EXTENSIONS);
    const inputs: readonly (readonly [string, string])[] = [
      [WARDROBE.mageBody, join(workDir, 'dawn-mage.glb')],
      [WARDROBE.source, join(workDir, 'default.glb')],
      [WARDROBE.rangerSource, join(workDir, 'woman-ranger.glb')],
    ];
    await Promise.all(
      inputs.map(async ([src, dst]: readonly [string, string]): Promise<void> => {
        const doc: Document = await io.read(src);
        for (const ext of doc.getRoot().listExtensionsUsed()) {
          if (ext.extensionName === 'EXT_meshopt_compression') ext.dispose();
        }
        await plainIo.write(dst, doc);
      }),
    );
    execFileSync(
      findBlender(),
      [
        '--background',
        '--python',
        WARDROBE.blenderScript,
        '--',
        '--mage',
        join(workDir, 'dawn-mage.glb'),
        '--default',
        join(workDir, 'default.glb'),
        '--ranger',
        join(workDir, 'woman-ranger.glb'),
        '--out',
        outPath,
      ],
      { stdio: 'inherit' },
    );
  } finally {
    rmSync(workDir, { recursive: true, force: true });
  }
}

function parseRawPath(): string | null {
  const args: readonly string[] = process.argv.slice(2);
  const rawIdx: number = args.indexOf('--raw');
  if (rawIdx < 0) return null;
  const rawArg: string | undefined = args[rawIdx + 1];
  if (rawArg === undefined || rawArg === '') throw new Error('Expected path after --raw');
  return rawArg;
}

async function build(): Promise<void> {
  await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);
  const io: NodeIO = new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
  const explicitRaw: string | null = parseRawPath();
  let rawPath: string = explicitRaw ?? '';
  let tempRawDir: string | null = null;
  try {
    if (explicitRaw === null) {
      tempRawDir = mkdtempSync(join(tmpdir(), 'mage-wardrobe-out-'));
      rawPath = join(tempRawDir, 'wardrobe_raw.glb');
      await generateRawWithBlender(io, rawPath);
    } else if (!existsSync(rawPath)) {
      throw new Error(`Raw Mage wardrobe GLB not found: ${rawPath}`);
    }
    const document: Document = await io.read(WARDROBE.source);
    const rawDocument: Document = await io.read(rawPath);
    const original: readonly Node[] = document.getRoot().listNodes().filter((node: Node): boolean => node.getMesh() !== null);
    const refNode = required(original.find((node: Node): boolean => node.getName() === 'Mage_Top'), 'reference top');
    const targetSkin: Skin = required(refNode.getSkin(), 'reference skin');
    const targetJointMap: ReadonlyMap<string, number> = new Map<string, number>(
      targetSkin.listJoints().map((joint: Node, index: number): readonly [string, number] => [joint.getName(), index]),
    );
    const materials: ReadonlyMap<MaterialKind, Material> = buildMaterials(document);
    const rawMeshes: readonly Node[] = rawDocument.getRoot().listNodes().filter((node: Node): boolean => node.getMesh() !== null);
    for (const node of rawMeshes) {
      copyPiece(document, targetSkin, targetJointMap, materials, node);
    }
    for (const node of original) node.dispose();
    checkPieces(document);
    await document.transform(prune({ keepLeaves: true }), reorder({ encoder: MeshoptEncoder, target: 'size' }));
    const buffer = required(document.getRoot().listBuffers()[0], 'wardrobe buffer');
    for (const accessor of document.getRoot().listAccessors()) accessor.setBuffer(buffer);
    document.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
    await io.write(`public/${WARDROBE.model}`, document);
    console.log(`Wrote public/${WARDROBE.model} with ${rawMeshes.length} pieces`);
  } finally {
    if (tempRawDir !== null) rmSync(tempRawDir, { recursive: true, force: true });
  }
}

await build();
