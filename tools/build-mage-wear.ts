import type { Node, Skin } from '@gltf-transform/core';
import { Document, NodeIO, Primitive } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { compactPrimitive, copyToDocument, createDefaultPropertyResolver, prune, quantize, reorder } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { mkdirSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fitMagePrimitive } from './fit-mage-wear.ts';
import { trimMageTop } from './trim-mage-top.ts';

const BUILD = {
  body: 'public/models/characters/dawn-mage.glb',
  originalWear: 'public/models/wear/woman',
  fittedWear: 'public/models/wear/mage',
  sourceOutfit: 'outfit',
  seamDigits: 5,
  leggingsHeight: 1,
  gloveSpan: 0.5,
  wrist: 0.46,
  originalWrist: 0.654,
  bootTop: 0.465,
  waist: 0.92,
} as const;

const DEFAULT_PIECES = ['Mage_Top', 'Mage_Sleeves', 'Mage_Gloves', 'Mage_Leggings', 'Mage_Boots'] as const;
type DefaultPiece = (typeof DEFAULT_PIECES)[number];

function needed<T>(value: T | null | undefined, name: string): T {
  if (value === null || value === undefined) throw new Error(`${name} is missing`);
  return value;
}

function copiedSkin(document: Document, donor: Skin): Skin {
  const root: Node = document.createNode('Mage_Skeleton');
  const scene = needed(document.getRoot().listScenes()[0], 'wear scene');
  scene.addChild(root);
  const skin: Skin = document.createSkin('Mage').setSkeleton(root);
  for (const joint of donor.listJoints()) {
    const copy: Node = document.createNode(joint.getName()).setMatrix(joint.getWorldMatrix());
    root.addChild(copy);
    skin.addJoint(copy);
  }
  const bind = needed(donor.getInverseBindMatrices(), 'Mage inverse bind matrices');
  const values: unknown = bind.getArray();
  if (!(values instanceof Float32Array)) throw new Error('Mage inverse bind matrices are not floats');
  return skin.setInverseBindMatrices(document.createAccessor('Mage_Bind').setType('MAT4').setArray(values.slice()));
}

function compact(document: Document, source: Primitive, indices: readonly number[]): Primitive {
  if (indices.length === 0) throw new Error('An outfit part has no triangles');
  const piece: Primitive = source.clone();
  for (const target of piece.listTargets()) piece.removeTarget(target);
  piece.setIndices(document.createAccessor().setType('SCALAR').setArray(Uint16Array.from(indices)));
  return compactPrimitive(piece);
}

function primitiveIndices(source: Primitive): Uint16Array | Uint32Array | Uint8Array {
  const stored: unknown = needed(source.getIndices(), 'clothing indices').getArray();
  if (stored instanceof Uint16Array || stored instanceof Uint32Array || stored instanceof Uint8Array) return stored;
  throw new Error('Clothing indices must be unsigned integers');
}

function outfitParts(source: Primitive): ReadonlyMap<DefaultPiece, readonly number[]> {
  const positions = needed(source.getAttribute('POSITION'), 'outfit positions');
  const indices: ArrayLike<number> = primitiveIndices(source);
  const components: Int32Array = Int32Array.from({ length: positions.getCount() }, (_: unknown, index): number => index);
  const find = (index: number): number => {
    let root: number = index;
    while (root !== components[root]) root = components[root] ?? root;
    let next: number = index;
    while (next !== root) {
      const parent: number = components[next] ?? root;
      components[next] = root;
      next = parent;
    }
    return root;
  };
  const weld = (a: number, b: number): void => {
    components[find(a)] = find(b);
  };
  const points: number[][] = [];
  const byPosition: Map<string, number> = new Map();
  for (let index: number = 0; index < components.length; index += 1) {
    const point: number[] = positions.getElement(index, []);
    points.push(point);
    const key: string = point.map((axis: number): string => axis.toFixed(BUILD.seamDigits)).join(',');
    const alias: number | undefined = byPosition.get(key);
    if (alias === undefined) byPosition.set(key, index);
    else weld(index, alias);
  }
  for (let corner: number = 0; corner < indices.length; corner += 3) {
    const a: number = indices[corner] ?? 0;
    weld(a, indices[corner + 1] ?? 0);
    weld(a, indices[corner + 2] ?? 0);
  }

  const highest: Map<number, number> = new Map();
  const side: Map<number, number> = new Map();
  points.forEach((point: number[], index: number): void => {
    const root: number = find(index);
    highest.set(root, Math.max(highest.get(root) ?? 0, point[1] ?? 0));
    side.set(root, Math.max(side.get(root) ?? 0, Math.abs(point[0] ?? 0)));
  });
  if (highest.size !== 4) throw new Error(`Expected the four Mage outfit components, found ${highest.size}`);
  const shaped: Map<DefaultPiece, number[]> = new Map(DEFAULT_PIECES.map((name: DefaultPiece): [DefaultPiece, number[]] => [name, []]));
  for (let corner: number = 0; corner < indices.length; corner += 3) {
    const tri: readonly number[] = [indices[corner] ?? 0, indices[corner + 1] ?? 0, indices[corner + 2] ?? 0];
    const root: number = find(tri[0] ?? 0);
    const y: number = tri.reduce((sum: number, index: number): number => sum + (points[index]?.[1] ?? 0), 0) / tri.length;
    const x: number = tri.reduce((sum: number, index: number): number => sum + Math.abs(points[index]?.[0] ?? 0), 0) / tri.length;
    if ((highest.get(root) ?? 0) < BUILD.leggingsHeight) shaped.get(y < BUILD.bootTop ? 'Mage_Boots' : 'Mage_Leggings')?.push(...tri);
    else if ((side.get(root) ?? 0) > BUILD.gloveSpan) shaped.get(x > BUILD.wrist ? 'Mage_Gloves' : 'Mage_Sleeves')?.push(...tri);
    else shaped.get('Mage_Top')?.push(...tri);
  }
  return shaped;
}

function defaultOutfit(donor: Document, original: Primitive, bone: Skin): Document {
  const document: Document = new Document();
  const scene = document.createScene('Mage clothes');
  const skin: Skin = copiedSkin(document, bone);
  const copy = copyToDocument(document, donor, [original]).get(original);
  if (!(copy instanceof Primitive)) throw new Error('Could not copy the Mage outfit');
  for (const [name, indices] of outfitParts(original)) {
    const part: Primitive = name === 'Mage_Top' ? trimMageTop(document, copy, indices, skin, BUILD.waist) : compact(document, copy, indices);
    scene.addChild(document.createNode(name).setMesh(document.createMesh(name).addPrimitive(part)).setSkin(skin));
  }
  return document;
}

const HAIR_FILES: ReadonlySet<string> = new Set<string>(['hair.glb', 'long_hair.glb']);

function sourceFiles(folder: string): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry): string[] => {
    const path: string = join(folder, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return path.endsWith('.glb') && !HAIR_FILES.has(entry.name) ? [path] : [];
  });
}

function removeSourceHands(document: Document, primitive: Primitive): Primitive | null {
  const positions = needed(primitive.getAttribute('POSITION'), 'sleeve positions');
  const indices: ArrayLike<number> = primitiveIndices(primitive);
  const kept: number[] = [];
  const point: number[] = [];
  for (let corner: number = 0; corner < indices.length; corner += 3) {
    const tri: readonly number[] = [indices[corner] ?? 0, indices[corner + 1] ?? 0, indices[corner + 2] ?? 0];
    const reach: number = tri.reduce((sum: number, index: number): number => sum + Math.abs(positions.getElement(index, point)[0] ?? 0), 0) / tri.length;
    if (reach < BUILD.originalWrist) kept.push(...tri);
  }
  return kept.length === 0 ? null : compact(document, primitive, kept);
}

function copyPrimitive(document: Document, source: Document, value: Primitive, resolve: ReturnType<typeof createDefaultPropertyResolver>): Primitive {
  const copy = copyToDocument(document, source, [value], resolve).get(value);
  if (!(copy instanceof Primitive)) throw new Error('Could not copy a clothing mesh');
  return copy;
}

function fitGear(source: Document, donor: Skin, defaults: Document, label: string): Document {
  const document: Document = new Document();
  const scene = document.createScene(label);
  const target: Skin = copiedSkin(document, donor);
  const resolve = createDefaultPropertyResolver(document, source);
  const glove: Primitive = needed(defaults.getRoot().listMeshes().find((mesh): boolean => mesh.getName() === 'Mage_Gloves')?.listPrimitives()[0], 'Mage glove geometry');
  const gloveResolve = createDefaultPropertyResolver(document, defaults);
  for (const node of source.getRoot().listNodes()) {
    const garment = node.getMesh();
    const skin: Skin | null = node.getSkin();
    if (garment === null || skin === null) continue;
    const name: string = node.getName();
    const mesh = document.createMesh(name);
    for (const original of garment.listPrimitives()) {
      const copy: Primitive = copyPrimitive(document, source, original, resolve).clone();
      for (const key of ['POSITION', 'NORMAL', 'JOINTS_0']) {
        const attribute = copy.getAttribute(key);
        if (attribute !== null) copy.setAttribute(key, attribute.clone());
      }
      const part: Primitive | null = name.endsWith('_Arms') ? removeSourceHands(document, copy) : copy;
      if (part === null) continue;
      fitMagePrimitive(part, skin, target, name.endsWith('_Body') || name.endsWith('_Coat'));
      mesh.addPrimitive(part);
    }
    if (name.endsWith('_Bracers')) mesh.addPrimitive(copyPrimitive(document, defaults, glove, gloveResolve).clone());
    if (mesh.listPrimitives().length > 0) scene.addChild(document.createNode(name).setMesh(mesh).setSkin(target));
  }
  return document;
}

async function write(io: NodeIO, path: string, document: Document, gear: boolean = false): Promise<void> {
  await document.transform(prune({ keepLeaves: true }));
  if (gear) await document.transform(reorder({ encoder: MeshoptEncoder, target: 'size' }), quantize({ pattern: /^(NORMAL|JOINTS_\d+|WEIGHTS_\d+|COLOR_\d+)$/ }));

  const buffer = document.getRoot().listBuffers()[0] ?? document.createBuffer();
  for (const accessor of document.getRoot().listAccessors()) accessor.setBuffer(buffer);
  for (const other of document.getRoot().listBuffers()) if (other !== buffer) other.dispose();
  document.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: gear ? EXTMeshoptCompression.EncoderMethod.FILTER : EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  await io.write(path, document);
  console.log(path);
}

async function main(): Promise<void> {
  const source: string | undefined = process.argv[2];
  if (source === undefined) throw new Error('Supply an untrimmed dawn-mage GLB');
  await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
  const io: NodeIO = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
  const donor: Document = await io.read(source);
  const outfit: Node = needed(donor.getRoot().listNodes().find((node: Node): boolean => node.getName() === BUILD.sourceOutfit), 'original outfit');
  const primitive: Primitive = needed(outfit.getMesh()?.listPrimitives()[0], 'original outfit mesh');
  const bind: Skin = needed(outfit.getSkin(), 'Mage skin');
  const defaults: Document = defaultOutfit(donor, primitive, bind);
  mkdirSync(join(BUILD.fittedWear, 'helms'), { recursive: true });
  await write(io, join(BUILD.fittedWear, 'default.glb'), defaults, true);
  await sourceFiles(BUILD.originalWear).reduce(async (prior: Promise<void>, original: string): Promise<void> => {
    await prior;
    const path: string = relative(BUILD.originalWear, original);
    await write(io, join(BUILD.fittedWear, path), fitGear(await io.read(original), bind, defaults, path), true);
  }, Promise.resolve());
  outfit.dispose();
  for (const material of donor.getRoot().listMaterials()) {
    if (material.getName() === 'head' || material.getName() === 'body') material.setName('skin');
  }
  await write(io, BUILD.body, donor);
}

await main();
