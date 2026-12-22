import { bakeMageCards, removeMageCards } from './mage-hair-cards.ts';
import { joinMageHair } from './mage-hair-seam.ts';
import { fillMageHair, freeFrontLocks } from './mage-hair-shape.ts';
import type { Accessor, Buffer as GltfBuffer, Document, Material, Mesh, Node, Primitive, Skin, Texture } from '@gltf-transform/core';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression, EXTTextureWebP } from '@gltf-transform/extensions';
import { dedup, prune, quantize, reorder } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { applyHairHelmTarget } from './build-mage-hair-helm.ts';
import { buildMageHairTextures } from './build-mage-hair-textures.ts';

const CONFIG = {
  model: 'public/models/characters/dawn-mage.glb',
  blenderScript: 'blender/polish_mage_hair.py',
  hairMesh: 'hair',
  crownMesh: 'hair_crown',
  hairMaterial: 'hair',
  normalScale: 0.82,
  endCutoff: 0.5,
  webpQuality: '88',
  normalWebpQuality: '92',
  quantized: /^(NORMAL|TANGENT|JOINTS_\d+|WEIGHTS_\d+|COLOR_\d+)$/,
} as const;

type GlbArray = Float32Array | Uint32Array | Uint16Array | Int16Array | Uint8Array | Int8Array;

function cloneTypedArray(raw: unknown, name: string): GlbArray {
  if (raw instanceof Float32Array) return new Float32Array(raw);
  if (raw instanceof Uint32Array) return new Uint32Array(raw);
  if (raw instanceof Uint16Array) return new Uint16Array(raw);
  if (raw instanceof Int16Array) return new Int16Array(raw);
  if (raw instanceof Uint8Array) return new Uint8Array(raw);
  if (raw instanceof Int8Array) return new Int8Array(raw);
  throw new Error(`Accessor ${name} has unsupported array`);
}

function copyAccessor(dstDoc: Document, buffer: GltfBuffer, src: Accessor): Accessor {
  const raw: unknown = src.getArray();
  return dstDoc.createAccessor(src.getName()).setType(src.getType()).setNormalized(src.getNormalized()).setArray(cloneTypedArray(raw, src.getName())).setBuffer(buffer);
}

function remapJointsAccessor(dstDoc: Document, buffer: GltfBuffer, src: Accessor, srcJoints: readonly string[], dstJointMap: ReadonlyMap<string, number>): Accessor {
  const count: number = src.getCount();
  const out: Uint16Array = new Uint16Array(count * 4);
  const el: number[] = [0, 0, 0, 0];
  for (let i: number = 0; i < count; i += 1) {
    src.getElement(i, el);
    for (let k: number = 0; k < 4; k += 1) {
      const srcIdx: number = el[k] ?? 0;
      const name: string | undefined = srcJoints[srcIdx];
      if (name === undefined) throw new Error(`Unmapped source joint index ${srcIdx} in ${src.getName()}`);
      const mapped: number | undefined = dstJointMap.get(name);
      if (mapped === undefined) throw new Error(`Base skin is missing joint "${name}" referenced by ${src.getName()}`);
      out[i * 4 + k] = mapped;
    }
  }
  return dstDoc.createAccessor(src.getName()).setType('VEC4').setArray(out).setBuffer(buffer);
}

function cloneMeshInto(dstDoc: Document, buffer: GltfBuffer, srcMesh: Mesh, srcJoints: readonly string[], dstJointMap: ReadonlyMap<string, number>, material: Material, name: string): Mesh {
  const dstMesh: Mesh = dstDoc.createMesh(name);
  const rawNames: unknown = srcMesh.getExtras()['targetNames'];
  if (Array.isArray(rawNames)) {
    const targetNames: string[] = rawNames.filter((entry: unknown): entry is string => typeof entry === 'string');
    dstMesh.setExtras({ targetNames });
  }
  dstMesh.setWeights([...srcMesh.getWeights()]);
  for (const srcPrim of srcMesh.listPrimitives()) {
    const dstPrim: Primitive = dstDoc.createPrimitive().setMode(srcPrim.getMode()).setMaterial(material);
    const srcIdx: Accessor | null = srcPrim.getIndices();
    if (srcIdx !== null) dstPrim.setIndices(copyAccessor(dstDoc, buffer, srcIdx));
    for (const semantic of srcPrim.listSemantics()) {
      const acc: Accessor | null = srcPrim.getAttribute(semantic);
      if (acc === null) continue;
      if (semantic === 'JOINTS_0') {
        dstPrim.setAttribute(semantic, remapJointsAccessor(dstDoc, buffer, acc, srcJoints, dstJointMap));
      } else {
        dstPrim.setAttribute(semantic, copyAccessor(dstDoc, buffer, acc));
      }
    }
    for (const srcTarget of srcPrim.listTargets()) {
      const dstTarget = dstDoc.createPrimitiveTarget(srcTarget.getName());
      for (const semantic of srcTarget.listSemantics()) {
        const acc: Accessor | null = srcTarget.getAttribute(semantic);
        if (acc !== null) dstTarget.setAttribute(semantic, copyAccessor(dstDoc, buffer, acc));
      }
      dstPrim.addTarget(dstTarget);
    }
    dstMesh.addPrimitive(dstPrim);
  }
  return dstMesh;
}

function encodeWebp(png: Uint8Array, folder: string, stem: string, quality: string): Uint8Array {
  const src: string = join(folder, `${stem}.png`);
  const dst: string = join(folder, `${stem}.webp`);
  writeFileSync(src, png);
  execFileSync('cwebp', ['-quiet', '-exact', '-q', quality, '-m', '6', src, '-o', dst]);
  return new Uint8Array(readFileSync(dst));
}

function hairMaterial(document: Document): Material {
  const found: Material | undefined = document.getRoot().listMaterials().find((entry: Material): boolean => entry.getName() === CONFIG.hairMaterial);
  if (found === undefined) throw new Error(`Missing material "${CONFIG.hairMaterial}" in dawn-mage.glb`);
  return found;
}

function paintColor(document: Document, material: Material, colorPng: Uint8Array, folder: string): void {
  const texture: Texture = material.getBaseColorTexture() ?? document.createTexture('hair_color');
  texture.setName('hair_color').setMimeType('image/webp').setURI('hair_color.webp').setImage(encodeWebp(colorPng, folder, 'hair_color', CONFIG.webpQuality));
  material.setBaseColorTexture(texture).setAlphaMode('MASK').setAlphaCutoff(CONFIG.endCutoff);
}

async function main(): Promise<void> {
  const args: string[] = process.argv.slice(2);
  const endsOnly: boolean = args.includes('--ends-only');
  const cardsOnly: boolean = endsOnly || args.includes('--cards-only');
  if (cardsOnly && args.length !== 1) throw new Error('--cards-only and --ends-only each run alone, on the shipped model');
  const sourcePath: string = cardsOnly ? CONFIG.model : args[0] ?? CONFIG.model;
  await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
  const io: NodeIO = new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });

  const workDir: string = mkdtempSync(join(tmpdir(), 'mage-hair-build-'));
  try {
    const baseDoc: Document = await io.read(sourcePath);
    const buffer: GltfBuffer | undefined = baseDoc.getRoot().listBuffers()[0];
    if (buffer === undefined) throw new Error('Missing model buffer');
    for (const accessor of baseDoc.getRoot().listAccessors()) {
      if (accessor.getBuffer() === null) accessor.setBuffer(buffer);
    }
    removeMageCards(baseDoc);
    const beforeSize: number = statSync(CONFIG.model).size;
    if (!cardsOnly) {
      const hairMat: Material = hairMaterial(baseDoc);

      const existingHairNode: Node | undefined = baseDoc.getRoot().listNodes().find((n: Node): boolean => n.getName() === CONFIG.hairMesh);
      const existingCrownNode: Node | undefined = baseDoc.getRoot().listNodes().find((n: Node): boolean => n.getName() === CONFIG.crownMesh);
      let textureMeshes: Mesh[] = [];

      if (existingCrownNode !== undefined && existingHairNode !== undefined) {
        const m1: Mesh | null = existingHairNode.getMesh();
        const m2: Mesh | null = existingCrownNode.getMesh();
        if (m1 === null || m2 === null) throw new Error('Split hair nodes are missing meshes');
        textureMeshes = [m1, m2];
      } else {
        const rawGlb: string = join(workDir, 'raw.glb');
        const polishedGlb: string = join(workDir, 'polished.glb');

        const rawDoc: Document = await io.read(sourcePath);
        removeMageCards(rawDoc);
        for (const ext of rawDoc.getRoot().listExtensionsUsed()) {
          if (ext.extensionName === EXTMeshoptCompression.EXTENSION_NAME) ext.dispose();
        }
        await io.write(rawGlb, rawDoc);

        execFileSync(process.env['BLENDER'] ?? 'blender', ['--background', '--factory-startup', '--python', CONFIG.blenderScript, '--', rawGlb, polishedGlb], { stdio: 'inherit' });

        const polishedDoc: Document = await io.read(polishedGlb);
        const srcSkin: Skin | undefined = polishedDoc.getRoot().listSkins()[0];
        if (srcSkin === undefined) throw new Error('Missing skin in polished hair GLB');
        const srcJoints: readonly string[] = srcSkin.listJoints().map((j: Node): string => j.getName());

        const dstSkin: Skin | undefined = baseDoc.getRoot().listSkins()[0];
        if (dstSkin === undefined) throw new Error('Missing skin in dawn-mage.glb');
        const dstJointMap: Map<string, number> = new Map<string, number>();
        dstSkin.listJoints().forEach((joint: Node, index: number): void => {
          dstJointMap.set(joint.getName(), index);
        });

        const srcHair: Mesh | undefined = polishedDoc.getRoot().listMeshes().find((m: Mesh): boolean => m.getName() === CONFIG.hairMesh);
        const srcCrown: Mesh | undefined = polishedDoc.getRoot().listMeshes().find((m: Mesh): boolean => m.getName() === CONFIG.crownMesh);
        if (srcHair === undefined || srcCrown === undefined) throw new Error('Missing split hair meshes in polished GLB');

        if (existingHairNode === undefined) throw new Error('Missing hair node in dawn-mage.glb');
        const rigParent: Node | null = existingHairNode.getParentNode();

        const oldHairMesh: Mesh | null = existingHairNode.getMesh();
        const newHairMesh: Mesh = cloneMeshInto(baseDoc, buffer, srcHair, srcJoints, dstJointMap, hairMat, CONFIG.hairMesh);
        existingHairNode.setMesh(newHairMesh);
        existingHairNode.setSkin(dstSkin);
        oldHairMesh?.dispose();

        const newCrownMesh: Mesh = cloneMeshInto(baseDoc, buffer, srcCrown, srcJoints, dstJointMap, hairMat, CONFIG.crownMesh);
        const crownNode: Node = baseDoc.createNode(CONFIG.crownMesh).setMesh(newCrownMesh).setSkin(dstSkin);
        if (rigParent !== null) rigParent.addChild(crownNode);
        else baseDoc.getRoot().listScenes()[0]?.addChild(crownNode);

        textureMeshes = [newHairMesh, newCrownMesh];
      }

      const { colorPng, normalPng } = buildMageHairTextures(textureMeshes);
      const normalWebp: Uint8Array = encodeWebp(normalPng, workDir, 'hair_normal', CONFIG.normalWebpQuality);

      paintColor(baseDoc, hairMat, colorPng, workDir);

      const oldNormTex: Texture | null = hairMat.getNormalTexture();
      const normalTex: Texture = oldNormTex ?? baseDoc.createTexture('hair_normal');
      normalTex.setName('hair_normal').setMimeType('image/webp').setURI('hair_normal.webp').setImage(normalWebp);
      hairMat.setNormalTexture(normalTex).setNormalScale(CONFIG.normalScale);

      joinMageHair(baseDoc);
      applyHairHelmTarget(baseDoc);

      baseDoc.createExtension(EXTTextureWebP).setRequired(true);
      await baseDoc.transform(
        dedup(),
        prune({ keepLeaves: true }),
        reorder({ encoder: MeshoptEncoder, target: 'size' }),
        quantize({ pattern: CONFIG.quantized }),
      );
    }
    fillMageHair(baseDoc);
    freeFrontLocks(baseDoc);
    if (endsOnly) {
      const shown: Mesh[] = baseDoc.getRoot().listMeshes().filter((mesh: Mesh): boolean => mesh.getName() === CONFIG.hairMesh || mesh.getName() === CONFIG.crownMesh);
      paintColor(baseDoc, hairMaterial(baseDoc), buildMageHairTextures(shown).colorPng, workDir);
    }
    bakeMageCards(baseDoc, workDir);
    baseDoc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
    await io.write(CONFIG.model, baseDoc);
    const afterSize: number = statSync(CONFIG.model).size;
    console.log(`Rebuilt ${CONFIG.model}: ${Math.round(beforeSize / 1024)} KB -> ${Math.round(afterSize / 1024)} KB`);
  } finally {
    rmSync(workDir, { recursive: true, force: true });
  }
}

await main();
