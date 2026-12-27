import type { Accessor, Document, Material, Mesh, Primitive, Texture } from '@gltf-transform/core';
import { join } from 'node:path';
import sharp from 'sharp';
import { smooth } from './mage-cloth-shape.ts';
import { required } from './mage-worn-parts.ts';
import { tailor, type Thread } from './traveller-tailoring.ts';

const ATLAS = {
  cloth: 2048,
  skin: 1024,
  colourQuality: 94,
  dataQuality: 96,
  gutter: 6,
  mm: 1000,
  collar: { low: 1425, high: 1500, inner: 96, outer: 134 },
  epsilon: 1e-9,
  half: 127.5,
  full: 255,
  normals: 0.61,
  pattern: 1.86,
  weave: 2.12,
  diagonal: 0.43,
  weaveDepth: 0.7,
  grain: 0.37,
  blotch: 0.069,
} as const;

const FIELD = {
  wool: [91, 86, 76], linen: [154, 139, 113], hose: [69, 65, 59], binding: [68, 49, 35],
  belt: [75, 50, 33], boot: [63, 46, 34], sole: [39, 30, 24], welt: 27, iron: [133, 125, 106], leather: [96, 73, 53],
  hardware: 0.46, shine: 0.57, matte: 0.74, ironRoughness: 0.51, grain: 0.42,
  ironValue: 164, pale: 178, midtone: 93, shadow: 0.53, light: 1.4, contrast: 0.0047,
  cool: 8, rust: 12, normal: 0.7, shoeRoughness: 0.69, leatherValue: 117,
} as const;

interface Layout {
  readonly names: string[];
  readonly panels: Uint8Array;
  readonly places: Float32Array;
}

interface Coordinates {
  readonly u: number;
  readonly v: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

interface Surface {
  readonly color: Buffer;
  readonly normal: Buffer;
  readonly packed: Buffer;
}

interface Inputs {
  readonly color: Texture;
  readonly normal: Texture;
  readonly packed: Texture;
}

function mark(layout: Layout, panel: number, a: Coordinates, b: Coordinates, c: Coordinates): void {
  const size: number = ATLAS.cloth;
  const ux: number = b.u - a.u;
  const uy: number = b.v - a.v;
  const vx: number = c.u - a.u;
  const vy: number = c.v - a.v;
  const den: number = ux * vy - vx * uy;
  if (Math.abs(den) < ATLAS.epsilon) return;
  const right: number = Math.min(size - 1, Math.max(a.u, b.u, c.u));
  const bottom: number = Math.min(size - 1, Math.max(a.v, b.v, c.v));
  const left: number = Math.max(0, Math.ceil(Math.min(a.u, b.u, c.u)));
  const top: number = Math.max(0, Math.ceil(Math.min(a.v, b.v, c.v)));
  for (let y: number = top; y <= bottom; y += 1) {
    for (let x: number = left; x <= right; x += 1) {
      const s: number = ((x - a.u) * vy - (y - a.v) * vx) / den;
      const t: number = ((y - a.v) * ux - (x - a.u) * uy) / den;
      if (s < 0 || t < 0 || s + t > 1) continue;
      const i: number = y * size + x;
      const w: number = 1 - s - t;
      layout.panels[i] = panel;
      layout.places[3 * i] = ATLAS.mm * (w * a.x + s * b.x + t * c.x);
      layout.places[3 * i + 1] = ATLAS.mm * (w * a.y + s * b.y + t * c.y);
      layout.places[3 * i + 2] = ATLAS.mm * (w * a.z + s * b.z + t * c.z);
    }
  }
}

function spread({ panels, places }: Layout): void {
  const size: number = ATLAS.cloth;
  const offsets: readonly number[] = [-1, 1, -size, size, size - 1, size + 1, 1 - size, -size - 1];
  let border: number[] = [];
  for (let i: number = 0; i < panels.length; i += 1) {
    if (panels[i] !== 0 && (panels[i - 1] === 0 || panels[i + 1] === 0 || panels[i - size] === 0 || panels[i + size] === 0)) border.push(i);
  }
  for (let step: number = 0; step < ATLAS.gutter; step += 1) {
    const next: number[] = [];
    for (const index of border) {
      for (const offset of offsets) {
        const neighbour: number = index + offset;
        if (panels[neighbour] !== 0 || Math.abs(neighbour % size - index % size) > 1) continue;
        panels[neighbour] = panels[index] ?? 0;
        for (let k: number = 0; k < 3; k += 1) places[3 * neighbour + k] = places[3 * index + k] ?? 0;
        next.push(neighbour);
      }
    }
    border = next;
  }
}

function printPanel(layout: Layout, name: string, part: Primitive): void {
  const uv: Accessor = required(part.getAttribute('TEXCOORD_0'), name);
  const pos: Accessor = required(part.getAttribute('POSITION'), name);
  const order: Accessor = required(part.getIndices(), name);
  const panel: number = layout.names.push(name) - 1;
  const points: Coordinates[] = Array.from({ length: pos.getCount() }, (_: unknown, index: number): Coordinates => {
    const [u = 0, v = 0] = uv.getElement(index, []);
    const [x = 0, y = 0, z = 0] = pos.getElement(index, []);
    return { u: u * ATLAS.cloth - 0.5, v: v * ATLAS.cloth - 0.5, x, y, z };
  });
  const at = (corner: number): Coordinates => required(points[order.getScalar(corner)], name);
  for (let i: number = 0; i < order.getCount(); i += 3) mark(layout, panel, at(i), at(i + 1), at(i + 2));
}

function layOut(meshes: readonly Mesh[], fabric: Material): Layout {
  const pixels: number = ATLAS.cloth ** 2;
  const layout: Layout = { names: [''], panels: new Uint8Array(pixels), places: new Float32Array(pixels * 3) };
  for (const mesh of meshes) {
    const name: string = mesh.getName();
    if (!/^(Peasant|Ranger|Traveller)_/.test(name)) continue;
    for (const part of mesh.listPrimitives()) {
      if (part.getMaterial() === fabric) printPanel(layout, name, part);
    }
  }
  spread(layout);
  return layout;
}

function byte(value: number): number {
  return Math.min(ATLAS.full, Math.max(0, Math.round(value)));
}

function reliefMap(normal: Buffer, height: Float32Array): void {
  const size: number = ATLAS.cloth;
  for (let i: number = 0; i < height.length; i += 1) {
    const left: number = height[i - 1] ?? 0;
    const right: number = height[i + 1] ?? 0;
    const up: number = height[i - size] ?? 0;
    const down: number = height[i + size] ?? 0;
    const x: number = (normal[i * 3] ?? 0) / ATLAS.half - 1 + (left - right) * ATLAS.normals;
    const y: number = (normal[i * 3 + 1] ?? 0) / ATLAS.half - 1 + (down - up) * ATLAS.normals;
    const z: number = (normal[i * 3 + 2] ?? 0) / ATLAS.half - 1;
    const scale: number = ATLAS.half / Math.max(ATLAS.epsilon, Math.hypot(x, y, z));
    normal[i * 3] = byte(ATLAS.half + scale * x);
    normal[i * 3 + 1] = byte(ATLAS.half + scale * y);
    normal[i * 3 + 2] = byte(ATLAS.half + scale * z);
  }
}

function finish({ color, normal, packed }: Surface, { names, panels, places }: Layout, fittedNormal: Buffer): void {
  const height: Float32Array = new Float32Array(panels.length);
  const p: Thread = { r: 0, g: 0, b: 0, metal: 0, rough: 0, relief: 0 };
  for (let i: number = 0; i < panels.length; i += 1) {
    const label: string = names[panels[i] ?? 0] ?? '';
    if (label === '') continue;
    const at: number = 3 * i;
    p.r = color[at] ?? 0;
    p.g = color[at + 1] ?? 0;
    p.b = color[at + 2] ?? 0;
    p.metal = (packed[at + 2] ?? 0) / ATLAS.full;
    p.rough = (packed[at + 1] ?? 0) / ATLAS.full;
    const x: number = Math.abs(places[at] ?? 0);
    const y: number = places[at + 1] ?? 0;
    const z: number = places[at + 2] ?? 0;
    if (label.endsWith('_Body') && y > ATLAS.collar.low && x < ATLAS.collar.outer) {
      const { low, high, inner, outer } = ATLAS.collar;
      const amount: number = smooth(low, high, y) * (1 - smooth(inner, outer, x));
      for (let channel: number = 0; channel < 3; channel += 1) {
        const current: number = normal[at + channel] ?? 0;
        normal[at + channel] = byte(current + ((fittedNormal[at + channel] ?? current) - current) * amount);
      }
    }
    p.relief = 0;
    const u: number = i % ATLAS.cloth;
    const v: number = Math.floor(i / ATLAS.cloth);
    const warp: number = Math.cos(ATLAS.pattern * u);
    const weft: number = Math.cos(ATLAS.weave * v);
    const pattern: number = Math.sin((v - u) * ATLAS.diagonal);
    const fibre: number = (warp + weft + (warp - weft) * pattern * ATLAS.weaveDepth) / 2;
    const grain: number = Math.sin(ATLAS.grain * (7 * u - 3 * v) + 3 * weft);
    const blotch: number = Math.sin(ATLAS.blotch * (u + 2 * v) + Math.sin(ATLAS.grain * v));
    const wear: number = 0.41 * grain + 0.31 * blotch + 0.28 * Math.cos(ATLAS.blotch * (2 * u - v) + grain);
    tailor(p, label, x, y, z, fibre, wear);
    color[at] = byte(p.r);
    color[at + 1] = byte(p.g);
    color[at + 2] = byte(p.b);
    packed[at + 1] = byte(p.rough * ATLAS.full);
    packed[at + 2] = byte(p.metal * ATLAS.full);
    height[i] = p.relief;
  }
  reliefMap(normal, height);
}

async function encode(data: Buffer, size: number, quality: number): Promise<Buffer> {
  return sharp(data, { raw: { width: size, height: size, channels: 3 } }).webp({ quality, smartSubsample: true }).toBuffer();
}

async function source(inputs: Inputs, folder: string, size: number): Promise<Surface> {
  const from = (texture: Texture): Promise<Buffer> => sharp(join(folder, `${texture.getName()}.png`)).removeAlpha().resize(size, size).raw().toBuffer();
  const [color, normal, packed] = await Promise.all([from(inputs.color), from(inputs.normal), from(inputs.packed)]);
  return { color, normal, packed };
}

async function dress(document: Document, material: Material, folder: string): Promise<void> {
  const inputs: Inputs = {
    color: required(material.getBaseColorTexture(), 'base color'),
    normal: required(material.getNormalTexture(), 'normal'),
    packed: required(material.getMetallicRoughnessTexture(), 'packed map'),
  };
  const skin: boolean = material.getName() === 'skin';
  const size: number = skin ? ATLAS.skin : ATLAS.cloth;
  const maps: Surface = await source(inputs, folder, size);
  if (!skin) {
    const fittedNormal: Buffer = await sharp(required(inputs.normal.getImage(), 'fitted collar normals')).removeAlpha().resize(size, size).raw().toBuffer();
    finish(maps, layOut(document.getRoot().listMeshes(), material), fittedNormal);
  }
  const [color, normal, packed] = await Promise.all([
    encode(maps.color, size, ATLAS.colourQuality),
    encode(maps.normal, size, ATLAS.dataQuality),
    encode(maps.packed, size, ATLAS.dataQuality),
  ]);
  inputs.color.setImage(color).setMimeType('image/webp');
  inputs.normal.setImage(normal).setMimeType('image/webp');
  inputs.packed.setImage(packed).setMimeType('image/webp');
  material.setRoughnessFactor(1).setExtras({ ...material.getExtras(), heroSurface: true });
}

export async function travellerAtlas(document: Document, folder: string): Promise<void> {
  const materials: Material[] = document.getRoot().listMaterials().filter((material: Material): boolean => material.getBaseColorTexture() !== null);
  await Promise.all(materials.map((material: Material): Promise<void> => dress(document, material, folder)));
}

export async function fieldAtlas(document: Document, name: string): Promise<void> {
  const root = document.getRoot();
  const fabric = required(root.listMaterials().find((part: Material): boolean => part.getName() === name), name);
  const base = required(fabric.getBaseColorTexture(), 'cloth');
  const properties = required(fabric.getMetallicRoughnessTexture(), 'cloth finish');
  const read = (map: Texture): Promise<Buffer> => sharp(required(map.getImage(), name)).removeAlpha().raw().toBuffer();
  const [color, packed] = await Promise.all([read(base), read(properties)]);
  const { names, panels, places } = layOut(root.listMeshes(), fabric);
  if (color.length !== panels.length * 3 || packed.length !== color.length) throw Error('Incorrect cloth map dimensions');
  const f = FIELD;
  for (let i: number = 0; i < panels.length; i++) {
    const garment: string = names[panels[i] ?? 0] ?? '';
    const at: number = 3 * i;
    const r: number = color[at] ?? 0;
    const g: number = color[at + 1] ?? 0;
    const b: number = color[at + 2] ?? 0;
    const hardware: boolean = (packed[at + 2] ?? 0) > f.hardware * ATLAS.full;
    const boot: boolean = garment.endsWith('_Feet');
    const hose: boolean = garment.endsWith('_Legs');
    const belt: boolean = garment.startsWith('Ranger_Belt');
    const iron: boolean = hardware && !boot && !hose;
    const warm: boolean = r > g + f.rust && g > b && r < f.pale;
    const linen: boolean = name === 'MI_Peasant' && !warm;
    const hide: boolean = boot || belt || garment.endsWith('_Bracers') || warm;
    const textile = linen ? f.linen : b > r + f.cool ? f.wool : f.leather;
    const shoe = (places[at + 1] ?? 0) < f.welt ? f.sole : f.boot;
    const dye = iron ? f.iron : boot ? shoe : belt ? f.belt : hose ? f.hose : hide ? f.binding : textile;
    const centre: number = boot ? f.leatherValue : hardware ? f.ironValue : dye === f.linen ? f.pale : f.midtone;
    const intensity: number = Math.min(f.light, Math.max(f.shadow, 1 + (Math.max(r, g, b) - centre) * f.contrast));
    color[at] = byte(dye[0] * intensity);
    color[at + 1] = byte(dye[1] * intensity);
    color[at + 2] = byte(dye[2] * intensity);
    const rough: number = iron ? f.ironRoughness : boot ? f.shoeRoughness : hide ? f.shine : f.matte;
    packed[at + 1] = byte(rough * ATLAS.full * (1 - f.grain) + (packed[at + 1] ?? 0) * f.grain);
    packed[at + 2] = iron ? byte(f.shine * ATLAS.full) : 0;
  }
  base.setImage(await encode(color, ATLAS.cloth, ATLAS.colourQuality));
  properties.setImage(await encode(packed, ATLAS.cloth, ATLAS.dataQuality));
  fabric.setNormalScale(f.normal).setExtras({ ...fabric.getExtras(), fieldCloth: true, fixedTrim: true });
}
