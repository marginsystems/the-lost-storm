import type { Document, Material } from '@gltf-transform/core';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression, EXTTextureWebP } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import sharp from 'sharp';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { Color, Vector3 } from 'three';
import { loadContent } from '../sim/content/content.ts';
import type { Content, PropDef, ZoneDef } from '../sim/content/types.ts';
import { WAKE_AMBIENCE, WAKE_ARCH } from '../src/opening/wake-reveal.ts';
import { CAMERA } from '../src/render/iso-camera.ts';
import { glimpseTurn } from '../src/render/void-glimpse.ts';
import { WAKE_BAKE } from '../src/render/wake-light-bake.ts';
import type { ZoneBakeScene } from '../src/render/zone-bake-scene.ts';
import { bakeFingerprint, bakesZone, ZONE_BAKE, zoneBakePath, zoneBakeScene } from '../src/render/zone-bake-scene.ts';
import type { LightBakeEntry, LightBakes } from '../src/render/zone-light-bakes.ts';
import { LIGHT_BAKES_FILE, readLightBakes } from '../src/render/zone-light-bakes.ts';
import type { LightDirections } from '../src/render/zone-light-direction.ts';
import { lightDirections, zoneDirectionPath } from '../src/render/zone-light-direction.ts';
import { readZoneProbes, zoneProbePath, zoneProbeScene } from '../src/render/zone-probes.ts';

type RGB = readonly [number, number, number];

interface Placement {
  readonly prop: string;
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
  readonly scale: number;
}

interface BakeProp {
  readonly model: string;
  readonly tint: RGB;
  readonly surfaces: Readonly<Record<string, RGB>>;
}

interface BakeScene {
  readonly span: number;
  readonly pixels: number;
  readonly placements: readonly Placement[];
  readonly props: Readonly<Record<string, BakeProp>>;
  readonly sky: RGB;
  readonly key: RGB;
  readonly keyIntensity: number;
}

const RADIANS: number = Math.PI / 180;

function rgb(value: string): RGB {
  const color: Color = new Color(value);
  return [color.r, color.g, color.b];
}

export function stageMaterials(materials: readonly Material[], modelIndex: number, overrides: Readonly<Record<string, RGB>>): Readonly<Record<string, RGB>> {
  const staged: Record<string, RGB> = {};
  for (const [slot, material] of materials.entries()) {
    const name: string = `wake-${modelIndex}-${slot}`;
    const original: string = material.getName();
    const tint: RGB | undefined = Object.hasOwn(overrides, original) ? overrides[original] : undefined;
    if (tint !== undefined) staged[name] = tint;
    material.setName(name);
    material.setBaseColorTexture(null).setNormalTexture(null).setMetallicRoughnessTexture(null).setOcclusionTexture(null).setEmissiveTexture(null);
  }
  return staged;
}

export async function stageModel(content: Content, prop: PropDef, folder: string, index: number): Promise<BakeProp> {
  const io: NodeIO = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  const model: Document = await io.read(resolve('public', prop.model));
  const overrides: Readonly<Record<string, RGB>> = Object.fromEntries(Object.entries(prop.surfaces).map(([slot, surface]: [string, string]): [string, RGB] => [slot, rgb(content.surfaces.get(surface)?.tint ?? '#ffffff')]));
  const surfaces: Readonly<Record<string, RGB>> = stageMaterials(model.getRoot().listMaterials(), index, overrides);
  for (const texture of model.getRoot().listTextures()) texture.dispose();
  for (const extension of model.getRoot().listExtensionsUsed()) if (extension instanceof EXTMeshoptCompression || extension instanceof EXTTextureWebP) extension.dispose();
  const [kept, ...extra] = model.getRoot().listBuffers();
  if (kept !== undefined) for (const accessor of model.getRoot().listAccessors()) accessor.setBuffer(kept);
  for (const buffer of extra) buffer.dispose();
  const path: string = join(folder, `wake-${index}.glb`);
  await io.write(path, model);
  return { model: path, tint: rgb(prop.tint ?? '#ffffff'), surfaces };
}

async function exportWake(content: Content, folder: string): Promise<BakeScene> {
  const arch = content.zones.get(WAKE_BAKE.zone)?.void?.glimpses[0];
  if (arch === undefined) throw new Error('No first In-Between glimpse to bake');
  const yaw: number = glimpseTurn(CAMERA.yawDegrees, WAKE_ARCH.turn);
  const up: Vector3 = new Vector3(0, 1, 0);
  const placements: Placement[] = [];
  const models: Map<string, Promise<BakeProp>> = new Map();
  for (const [index, piece] of arch.pieces.entries()) {
    const def: PropDef | undefined = content.props.get(piece.prop);
    if (def === undefined) throw new Error(`Unknown opening ruin prop ${piece.prop}`);
    const point: Vector3 = new Vector3(piece.x, 0, piece.z).applyAxisAngle(up, yaw).multiplyScalar(WAKE_ARCH.scale);
    placements.push({ prop: def.id, x: point.x, z: point.z, yaw: yaw + piece.rotationDegrees * RADIANS, scale: WAKE_ARCH.scale * piece.scale * def.scale });
    if (!models.has(def.id)) models.set(def.id, stageModel(content, def, folder, index));
  }
  const loaded: [string, BakeProp][] = await Promise.all([...models].map(async ([id, model]): Promise<[string, BakeProp]> => [id, await model]));
  const props: Record<string, BakeProp> = Object.fromEntries(loaded);
  return { span: WAKE_BAKE.size, pixels: WAKE_BAKE.pixels, placements, props, sky: rgb(WAKE_AMBIENCE.skyColor), key: rgb(WAKE_AMBIENCE.keyColor), keyIntensity: WAKE_AMBIENCE.keyIntensity };
}

export const BAKE_TOOL = {
  webpQuality: 90,
  alphaQuality: 100,
  kilobyte: 1024,
} as const;

interface ZoneExport {
  readonly mode: 'zone';
  readonly x: number;
  readonly z: number;
  readonly width: number;
  readonly depth: number;
  readonly pixelsX: number;
  readonly pixelsZ: number;
  readonly poolKnee: number;
  readonly placements: readonly ZonePlacementExport[];
  readonly props: Readonly<Record<string, BakeProp>>;
  readonly lights: ZoneBakeScene['lights'];
  readonly floor: ZoneBakeScene['floor'];
}

interface ZonePlacementExport extends Placement {
  readonly y: number;
  readonly lit: boolean;
}

function runBlender(manifest: string, pixels: string, what: string): void {
  const blender: string = process.env['STORM_BLENDER'] ?? 'blender';
  const baked = spawnSync(blender, ['--background', '--factory-startup', '--python-exit-code', '1', '--python', 'blender/bake_zone_light.py', '--', manifest, pixels], { stdio: 'inherit' });
  if (baked.error !== undefined) throw baked.error;
  if (baked.status !== 0) throw new Error(`Blender could not bake ${what}`);
}

function encode(pixels: string, output: string, lossless: boolean, what: string): void {
  const flags: string[] = lossless ? ['-lossless', '-exact'] : ['-q', String(BAKE_TOOL.webpQuality), '-alpha_q', String(BAKE_TOOL.alphaQuality), '-exact'];
  const encoded = spawnSync('cwebp', ['-quiet', ...flags, pixels, '-o', output], { stdio: 'inherit' });
  if (encoded.error !== undefined) throw encoded.error;
  if (encoded.status !== 0) throw new Error(`Could not encode the lightmap of ${what}`);
}

async function exportZone(content: Content, scene: ZoneBakeScene, folder: string): Promise<ZoneExport> {
  const models: Map<string, Promise<BakeProp>> = new Map();
  let index: number = 0;
  for (const placement of scene.placements) {
    const key: string = JSON.stringify([placement.prop, placement.model]);
    if (models.has(key)) continue;
    const def: PropDef | undefined = content.props.get(placement.prop);
    if (def === undefined) throw new Error(`Unknown prop ${placement.prop} in ${scene.zone}`);
    models.set(key, stageModel(content, { ...def, model: placement.model }, folder, index));
    index += 1;
  }
  const loaded: [string, BakeProp][] = await Promise.all([...models].map(async ([id, model]): Promise<[string, BakeProp]> => [id, await model]));
  return {
    mode: 'zone',
    x: scene.x,
    z: scene.z,
    width: scene.width,
    depth: scene.depth,
    pixelsX: scene.pixelsX,
    pixelsZ: scene.pixelsZ,
    poolKnee: ZONE_BAKE.poolKnee,
    placements: scene.placements.map((placement): ZonePlacementExport => ({ prop: JSON.stringify([placement.prop, placement.model]), x: placement.x, y: placement.y, z: placement.z, yaw: placement.yaw, scale: placement.scale, lit: placement.lit })),
    props: Object.fromEntries(loaded),
    lights: scene.lights,
    floor: scene.floor,
  };
}

function readBakes(): LightBakes {
  return existsSync(LIGHT_BAKES_FILE) ? readLightBakes(JSON.parse(readFileSync(LIGHT_BAKES_FILE, 'utf8'))) : { zones: {} };
}

function writeBakes(bakes: LightBakes): void {
  const zones: Record<string, LightBakeEntry> = Object.fromEntries(Object.entries(bakes.zones).toSorted(([a], [b]): number => a.localeCompare(b)));
  writeFileSync(LIGHT_BAKES_FILE, `${JSON.stringify({ zones }, null, 2)}\n`);
}

async function bakeDirections(scene: ZoneBakeScene): Promise<string> {
  const directions: LightDirections = lightDirections(scene);
  const output: string = resolve('public', zoneDirectionPath(scene.zone));
  mkdirSync(dirname(output), { recursive: true });
  await sharp(Buffer.from(directions.rgba), { raw: { width: directions.width, height: directions.height, channels: 4 } }).webp({ lossless: true, exact: true }).toFile(output);
  return output;
}

async function directionsOnly(content: Content, zone: ZoneDef): Promise<void> {
  const scene: ZoneBakeScene = zoneBakeScene(content, zone);
  const bakes: LightBakes = readBakes();
  const entry: LightBakeEntry | undefined = bakes.zones[zone.id];
  if (entry === undefined || entry.fingerprint !== bakeFingerprint(scene)) throw new Error(`Bake ${zone.id} with --zone first: its lightmap is missing or stale`);
  const output: string = await bakeDirections(scene);
  writeBakes({ zones: { ...bakes.zones, [zone.id]: { ...entry, directions: true } } });
  console.log(`${zone.id}: light directions, ${Math.round(statSync(output).size / BAKE_TOOL.kilobyte)} KB`);
}

async function bakeZone(content: Content, zone: ZoneDef, capture: boolean = false): Promise<void> {
  const scene: ZoneBakeScene = zoneBakeScene(content, zone);
  const folder: string = mkdtempSync(join(tmpdir(), `storm-zone-bake-${zone.id}-`));
  try {
    const manifest: string = join(folder, 'scene.json');
    const bakes: LightBakes = readBakes();
    const probes = capture || bakes.zones[zone.id]?.probes !== undefined ? zoneProbeScene(content, zone, scene) : undefined;
    writeFileSync(manifest, JSON.stringify({ ...await exportZone(content, scene, folder), probes }));
    const pixels: string = join(folder, 'bake.png');
    const started: number = Date.now();
    runBlender(manifest, pixels, zone.id);
    const output: string = resolve('public', zoneBakePath(zone.id));
    mkdirSync(dirname(output), { recursive: true });
    encode(pixels, output, false, zone.id);
    const directions: boolean = bakes.zones[zone.id]?.directions === true;
    if (directions) await bakeDirections(scene);
    const stamp: string | undefined = probes === undefined ? undefined : bakeFingerprint(scene, probes);
    if (stamp !== undefined) {
      const bytes: Buffer = Buffer.concat([Buffer.from(stamp), readFileSync(join(folder, 'probes.bin'))]);
      const volume = readZoneProbes(zone, stamp, bytes, scene.lights.length);
      writeFileSync(resolve('public', zoneProbePath(zone.id)), bytes);
      console.log(`${zone.id}: ${volume.innerCells + 1} x ${volume.innerCells + 1} x ${volume.layerCount} probes, peak ${volume.maxIrradiance}, ${bytes.length} bytes`);
    }
    const entry: LightBakeEntry = {
      x: scene.x, z: scene.z, width: scene.width, depth: scene.depth, texel: scene.texel, fingerprint: bakeFingerprint(scene),
      ...(directions ? { directions } : {}), ...(stamp === undefined ? {} : { probes: stamp }),
    };
    writeBakes({ zones: { ...bakes.zones, [zone.id]: entry } });
    console.log(`${zone.id}: ${scene.pixelsX} x ${scene.pixelsZ} px, ${Math.round(statSync(output).size / BAKE_TOOL.kilobyte)} KB, ${Math.round((Date.now() - started) / 1000)} s`);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

export function staleZones(content: Content, bakes: LightBakes): string[] {
  return [...content.zones.values()].filter((zone: ZoneDef): boolean => {
    if (!bakesZone(zone)) return false;
    const entry = bakes.zones[zone.id];
    const scene = zoneBakeScene(content, zone);
    if (entry?.fingerprint !== bakeFingerprint(scene)) return true;
    return entry.probes !== undefined && entry.probes !== bakeFingerprint(scene, zoneProbeScene(content, zone, scene));
  }).map((zone: ZoneDef): string => zone.id);
}

async function bakeWake(): Promise<void> {
  const folder: string = mkdtempSync(join(tmpdir(), 'storm-wake-bake-'));
  try {
    const manifest: string = join(folder, 'scene.json');
    writeFileSync(manifest, JSON.stringify(await exportWake(loadContent(), folder)));
    const output: string = resolve('public', WAKE_BAKE.path);
    mkdirSync(dirname(output), { recursive: true });
    const pixels: string = join(folder, 'bake.png');
    runBlender(manifest, pixels, 'the In-Between opening');
    encode(pixels, output, true, 'the In-Between opening');
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

async function main(): Promise<void> {
  const [mode, zoneId] = process.argv.slice(2);
  await MeshoptDecoder.ready;
  const content: Content = loadContent();
  switch (mode) {
    case '--wake':
      await bakeWake();
      return;
    case '--zone': {
      const zone: ZoneDef | undefined = zoneId === undefined ? undefined : content.zones.get(zoneId);
      if (zone === undefined || !bakesZone(zone)) throw new Error(`No tiled zone ${zoneId ?? ''} to bake`);
      await bakeZone(content, zone, process.argv.includes('--probes'));
      return;
    }
    case '--directions': {
      const zone: ZoneDef | undefined = zoneId === undefined ? undefined : content.zones.get(zoneId);
      if (zone === undefined || !bakesZone(zone)) throw new Error(`No tiled zone ${zoneId ?? ''} to bake`);
      await directionsOnly(content, zone);
      return;
    }
    case '--all':
      for (const zone of content.zones.values()) if (bakesZone(zone)) await bakeZone(content, zone);
      return;
    case '--stale':
      for (const id of staleZones(content, readBakes())) console.log(id);
      return;
    case undefined:
    default:
      throw new Error('Usage: node tools/bake-zone-light.ts --wake | --zone <id> [--probes] | --directions <id> | --all | --stale');
  }
}

if (import.meta.main) await main();
