import type { Accessor, Document, Material, Primitive, Texture } from '@gltf-transform/core';
import { EXTMeshoptCompression, EXTTextureWebP } from '@gltf-transform/extensions';
import { quantize, tangents, unweld, weld } from '@gltf-transform/functions';
import sharp from 'sharp';
import { Vector3 } from 'three';
import { generateTangents, ready } from 'three/addons/libs/mikktspace.module.js';
import { modelFiles } from './model-size.ts';

const PLATE = {
  file: 'public/models/creatures/golem.glb',
  size: 1024, quality: 90, units: 1000,
  domeScale: 0.026, domeCenter: 22.65, domeDepth: 1.7,
  finOrigin: 0.08, finScale: 0.038, finHeight: 0.025, finCenter: 8.5,
  browScale: 0.009, browHeight: 0.031, browCenter: 21,
  wear: 1.7, edge: 1.25, max: 255,
  panel: [0.5, 0.73, 1.1], stoneBase: [53, 55, 45], stoneGain: [1.79, 1.64, 1.4],
  brassBase: [64, 26, 0], brassGain: [1, 0.9, 0.53],
  metalTilt: 116, stoneTilt: 128, metalStrength: 0.9, stoneStrength: 0.55,
  metalRoughness: 74, metalVariance: 0.88, stoneVariance: 0.97,
  corrosion: 105, exposed: 1.55, patina: 180, abrasion: 8,
  socket: [0.036, 0.051, 0.06, 1], ember: [0.72, 0.22, 0.025],
} as const;

const CARVING = {
  socket: 3.42, eyeCenter: 20.96, eyeRise: 0.51, eyeScale: 0.4, eyeSpread: 1.16,
  eyeProject: -3.95, socketDepth: 1.1, eyeDepth: 2.32, edgeDepth: 0.17,
  pupil: 3.85, slitWidth: 1.49, slitHeight: 0.89, slitBend: 0.14, slitTip: 0.47, slitDepth: 0.084,
  beak: 17.36, beakWidth: 0.4, beakFlare: 0.4, beakLength: 3.2, beakDrop: 1.05, guardEdge: 19.55, guardDepth: 2.95,
  browBase: 21, browSpan: 1.5, browArch: 1.7, browFlare: 0.85, browRise: 0.72, browDrop: 0.72,
  browSet: -5.12, browDepth: 0.9, browOut: 0.16, browCurve: 3.1,
  chin: 14.89, chinReach: -2.13, chinTaper: 0.18, jaw: 6.1, crown: 1.085, nape: 6.9,
  cheek: 19.77, cheekHeight: 1.35, cheekStart: 2.2, cheekSpan: 2.4, cheekWidth: 1.6, cheekCut: 0.71,
  horns: 25.1, hornHeight: 5.3, flare: 1.56, sweep: 0.25, crest: 0.47,
  crease: 0.73, socketCrease: 0.4,
} as const;

function weight(n: number): number {
  return Math.max(0, Math.min(1, n));
}

function carved(p: Vector3, name: string, visor: boolean): Vector3 {
  const c = CARVING;
  const side: number = Math.sign(p.x);
  const x: number = Math.abs(p.x);
  const { y, z } = p;
  if (name === 'Eye_White' || name === 'Eye_Black') {
    const slit: boolean = name === 'Eye_Black';
    const dx: number = x - c.pupil;
    const span: number = slit ? c.pupil + c.slitWidth * dx : c.socket + c.eyeSpread * (x - c.socket);
    const reach: number = span - c.pupil;
    const seat: number = c.eyeProject + c.slitBend * reach * reach + c.edgeDepth * reach;
    const depth: number = slit ? -c.slitDepth : c.socketDepth * Math.max(0, y + c.eyeDepth);
    const height: number = slit ? c.slitHeight * (1 - c.slitTip * dx * dx) : c.eyeScale;
    return new Vector3(side * span, seat + depth, c.eyeCenter + c.eyeRise * (span - c.socket) + height * (z - c.eyeCenter));
  }
  if (visor) {
    const ridge: number = weight((z - c.browBase) / c.browSpan);
    const taper: number = weight((z - c.beak) / c.beakLength);
    const width: number = c.beakWidth + c.beakFlare * taper;
    const flare: number = Math.max(0, x - c.browArch) * ridge;
    return new Vector3(side * (width * x + c.browFlare * flare),
      y - (y - c.browSet) * (1 - c.browDepth) * taper - x * ridge * c.browOut * weight(1 - flare / c.browCurve),
      z - c.beakDrop * weight((z - c.guardEdge) / c.guardDepth) + c.browRise * flare - ridge * c.browDrop);
  }
  const jaw: number = weight((z - c.chin) / c.jaw);
  const cheek: number = weight(1 - Math.abs(z - c.cheek) / c.cheekHeight) * weight((x - c.cheekStart) / c.cheekSpan);
  const horn: number = weight((z - c.horns) / c.hornHeight) ** 2;
  const width: number = c.chinTaper + jaw * (c.crown - c.chinTaper);
  const depth: number = y - (y - c.chinReach) * (1 - c.chinTaper) * (1 - jaw) * (1 - weight(y / c.nape));
  return new Vector3(side * (x * width + c.cheekWidth * cheek + c.flare * horn),
    depth - c.cheekCut * cheek + c.sweep * horn,
    z + c.crest * jaw * weight(1 - x / c.cheekStart) * weight(1 - y / c.nape));
}

interface Corner {
  readonly point: Vector3;
  readonly fan: Vector3[];
}

function carve(doc: Document, part: Primitive, name: string): void {
  const position: Accessor | null = part.getAttribute('POSITION');
  const normal: Accessor | null = part.getAttribute('NORMAL');
  const joints: Accessor | null = part.getAttribute('JOINTS_0');
  const weights: Accessor | null = part.getAttribute('WEIGHTS_0');
  const skin = doc.getRoot().listSkins()[0];
  if (!position || !normal || !joints || !weights || !skin) throw new Error('Goleling needs its original skin');
  const bones = skin.listJoints();
  const fans = new Map<string, Vector3[]>();
  const corners: (Corner | null)[] = [];
  for (let i: number = 0; i < position.getCount(); i += 1) {
    const controls: number[] = joints.getElement(i, []);
    const influence: number[] = weights.getElement(i, []);
    const bone: string = bones[controls[0] ?? -1]?.getName() ?? '';
    if (bone.startsWith('Wing')) {
      corners.push(null);
      continue;
    }
    const at: Vector3 = point(position, i);
    const key: string = at.toArray().join(',');
    const fan: Vector3[] = fans.get(key) ?? [];
    fans.set(key, fan);
    const sculpt: Vector3 = carved(at, name, bone === 'Head' && influence[0] === 1);
    position.setElement(i, sculpt.clone().divideScalar(PLATE.units).toArray());
    corners.push({ point: sculpt, fan });
  }
  const crease: number = name === 'Eye_White' ? CARVING.socketCrease : CARVING.crease;
  const faces = new Map<number, Vector3>();
  for (let i: number = 0; i < corners.length; i += 3) {
    const a = corners[i];
    const b = corners[i + 1];
    const c = corners[i + 2];
    if (!a || !b || !c) continue;
    const face: Vector3 = b.point.clone().sub(a.point).cross(c.point.clone().sub(a.point)).normalize();
    for (const corner of [a, b, c]) corner.fan.push(face);
    faces.set(i, face);
  }
  for (const [i, face] of faces) {
    for (const index of [i, i + 1, i + 2]) {
      const smooth = new Vector3();
      for (const adjacent of corners[index]?.fan ?? []) {
        if (face.dot(adjacent) >= crease) smooth.add(adjacent);
      }
      normal.setElement(index, smooth.normalize().toArray());
    }
  }
}

function point(source: Accessor, index: number): Vector3 {
  return new Vector3().fromArray(source.getElement(index, [])).multiplyScalar(PLATE.units);
}

function frame(positions: Float32Array, normals: Float32Array, uv: Float32Array): Float32Array {
  const unit = new Float32Array(normals.length);
  const normal = new Vector3();
  for (let i: number = 0; i < normals.length; i += 3) normal.fromArray(normals, i).normalize().toArray(unit, i);
  return generateTangents(positions, unit, uv);
}

function chart(doc: Document, part: Primitive, name: string): void {
  const position: Accessor | null = part.getAttribute('POSITION');
  const joints: Accessor | null = part.getAttribute('JOINTS_0');
  if (position === null || joints === null || part.getIndices() !== null) throw new Error('Expected triangle corners in bind pose');
  const bones = doc.getRoot().listSkins()[0]?.listJoints();
  const coords = new Float32Array(position.getCount() * 2);
  for (let first: number = 0; first < position.getCount(); first += 3) {
    const a: Vector3 = point(position, first);
    const b: Vector3 = point(position, first + 1);
    const c: Vector3 = point(position, first + 2);
    const normal: Vector3 = new Vector3().crossVectors(b.clone().sub(a), c.clone().sub(a));
    const side: boolean = Math.abs(normal.x) > Math.max(Math.abs(normal.y), Math.abs(normal.z));
    const top: boolean = !side && Math.abs(normal.z) > Math.abs(normal.y);
    const back: boolean = !side && !top && normal.y > 0;
    const wing: boolean = [first, first + 1, first + 2].some((i: number): boolean => {
      const controls: number[] = joints.getElement(i, []);
      return bones?.[controls[0] ?? -1]?.getName().startsWith('Wing') === true;
    });
    let at: number = first * 2;
    for (const { x, y, z } of [a, b, c]) {
      const depth: number = y - PLATE.domeDepth;
      if (wing) {
        coords[at++] = PLATE.finOrigin + PLATE.finScale * Math.abs(x);
        coords[at++] = 0.75 - PLATE.finHeight * ((z - y) / Math.SQRT2 - PLATE.finCenter);
      } else if (name === 'Goleling_Secondary') {
        coords[at++] = PLATE.finOrigin + PLATE.browScale * (side ? depth : x);
        coords[at++] = 0.75 - PLATE.browHeight * (top ? depth : z - PLATE.browCenter);
      } else {
        coords[at++] = (back ? 0.25 : 0.75) + PLATE.domeScale * (side ? depth : x);
        coords[at++] = 0.25 - PLATE.domeScale * (top ? depth : z - PLATE.domeCenter);
      }
    }
  }
  part.setAttribute('TEXCOORD_0', doc.createAccessor().setType('VEC2').setArray(coords).setBuffer(position.getBuffer()));
}

async function inlay(): Promise<Buffer> {
  const { size, finOrigin, finScale, finHeight, finCenter } = PLATE;
  const pattern: string = `<svg width="${size}" height="${size}" xmlns="http://www.w3.org/2000/svg">
    <g stroke="white" fill="none" stroke-linejoin="round">
      <path stroke-width="15" d="M256 208l75 63-75 85-75-85zM256 208v-48M256 356v44M181 271l-58-33M331 271l58-33"/>
      <path stroke-width="6" d="M256 190l94 80-94 107-94-107zM151 271l-39-21M361 271l39-21"/>
      <path fill="white" d="M256 232l30 37-30 52-30-52z"/>
      <g transform="translate(${size * finOrigin} ${size * (0.75 + finHeight * finCenter)}) scale(${size * finScale} ${-size * finHeight})">
        <path stroke-width=".52" d="M5 11Q8 10.3 12 11.9Q16.8 13.1 21.1 7.9M11.2 2L12.2 11.7"/>
        <path stroke-width=".32" d="M6.2 10L10.7 5.4 11.25 10.4Q8.7 10 6.2 10ZM12.45 5.2L12.95 11Q16.1 11.8 19.25 8.35Q15.6 7.5 12.45 5.2Z"/>
        <path stroke-width=".15" d="M12.17 4L12.74 11.35Q16.8 12.3 20.07 8.1Q15 6.62 12.17 4ZM13 6.35L15 10.8 14.75 7.5 17.2 10"/>
        <path stroke-width=".38" d="M0 2V15M-1.5 12H1.5"/>
      </g>
    </g>
  </svg>`;
  return sharp(Buffer.from(pattern)).flatten({ background: 'black' }).greyscale().blur(PLATE.edge).raw().toBuffer();
}

type Finish = 'color' | 'normal' | 'orm';

async function atlas(doc: Document, mask: Buffer, finish: Finish): Promise<Texture> {
  const texture: Texture = doc.createTexture(`Goleling_${finish}`).setMimeType('image/webp');
  const { size, max } = PLATE;
  const read = (name: string): Promise<Buffer> => sharp(`public/textures/${name}_${finish}.webp`).removeAlpha().raw().toBuffer();
  const [rock, iron] = await Promise.all([read('dark_stone'), read('iron')]);
  const rgb = new Uint8ClampedArray(size * size * 3);
  const relief = (i: number): number => (mask[i] ?? 0) / max;
  for (let i: number = 0; i < size * size; i += 1) {
    const metal: boolean = i >= size * size / 2;
    const line: number = relief(i);
    const sample: Buffer = metal || line > 0.5 ? iron : rock;
    const offset: number = i * 3;
    const r: number = sample[offset] ?? 0;
    const g: number = sample[offset + 1] ?? 0;
    const b: number = sample[offset + 2] ?? 0;
    if (finish === 'color') {
      const stone: number = (r + g + b) / 3;
      for (const channel of [0, 1, 2] as const) {
        const value: number = sample[offset + channel] ?? 0;
        const base: number = metal ? value * PLATE.panel[channel] : PLATE.stoneBase[channel] + stone * PLATE.stoneGain[channel];
        const brass: number = PLATE.brassBase[channel] + value * PLATE.brassGain[channel];
        rgb[offset + channel] = base + (brass - base) * line;
      }
    } else if (finish === 'normal') {
      const tilt: number = metal ? PLATE.metalTilt : PLATE.stoneTilt;
      const strength: number = metal ? PLATE.metalStrength : PLATE.stoneStrength;
      const x: number = (r - tilt) * strength / 127 + PLATE.wear * (relief(i - 1) - relief(i + 1));
      const y: number = (g - tilt) * strength / 127 + PLATE.wear * (relief(i + size) - relief(i - size));
      const unit: number = 127 / Math.hypot(x, y, 1);
      rgb.set([128 + x * unit, 128 + y * unit, 128 + unit], offset);
    } else {
      const roughness: number = metal ? PLATE.metalRoughness + PLATE.metalVariance * g : g * PLATE.stoneVariance;
      const exposed: number = metal ? (r - PLATE.corrosion) * PLATE.exposed : 0;
      rgb.set([r, roughness * (1 - line) + (g + PLATE.abrasion) * line, exposed * (1 - line) + PLATE.patina * line], offset);
    }
  }
  const image: Buffer = await sharp(rgb, { raw: { width: size, height: size, channels: 3 } }).webp({ quality: PLATE.quality, effort: 6, smartSubsample: true }).toBuffer();
  return texture.setImage(image);
}

async function main(): Promise<void> {
  const [source, target = PLATE.file] = process.argv.slice(2);
  if (source === undefined) throw new Error('Pass the simplified unpainted Goleling body');
  const io = await modelFiles();
  const doc: Document = await io.read(source);
  if (doc.getRoot().listTextures().length > 0) throw new Error('Already painted');
  await ready;
  await doc.transform(unweld());
  const mask: Buffer = await inlay();
  const [base, detail, packed] = await Promise.all([atlas(doc, mask, 'color'), atlas(doc, mask, 'normal'), atlas(doc, mask, 'orm')]);
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const part of mesh.listPrimitives()) {
      const surface: Material | null = part.getMaterial();
      if (surface === null) throw new Error('Missing Goleling material');
      const name: string = surface.getName();
      chart(doc, part, name);
      carve(doc, part, name);
      surface.setExtras({ heroSurface: true }).setBaseColorTexture(base).setNormalTexture(detail).setMetallicRoughnessTexture(packed);
      surface.setMetallicFactor(1).setRoughnessFactor(1).setBaseColorFactor(name === 'Eye_White' ? [...PLATE.socket] : [1, 1, 1, 1]);
      if (name === 'Eye_Black') surface.setEmissiveFactor([...PLATE.ember]);
    }
  }
  await doc.transform(tangents({ generateTangents: frame }), weld(), quantize({ pattern: /^TANGENT$/ }));
  doc.createExtension(EXTTextureWebP).setRequired(true);
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  await io.write(target, doc);
}

if (import.meta.main) await main();
