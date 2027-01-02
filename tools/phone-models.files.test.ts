import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, sep } from 'node:path';
import { test } from 'node:test';
import type { GLTF, NodeIO } from '@gltf-transform/core';
import { PHONE_COPIED, PHONE_MODELS, phoneCopyOf } from '../src/mobile/phone-models.ts';
import type { LosslessPicture } from './glb-pictures.ts';
import { losslessPictures } from './glb-pictures.ts';
import { largePictureBytes, modelFiles } from './model-size.ts';
import { markOf, PHONE_COPY, sourceMark } from './phone-models.ts';

const COPY_FROM_BYTES: number = 500_000;
const LOSSLESS_MOST: number = 32 * 1024;
const REFRESH: string = 'run node tools/phone-models.ts';

function onDisk(path: string): string {
  return join(PHONE_COPY.publicFolder, path);
}

function modelsUnder(folder: string): string[] {
  return readdirSync(onDisk(folder), { recursive: true, encoding: 'utf8' })
    .filter((name: string): boolean => name.endsWith('.glb'))
    .map((name: string): string => `${folder}${name.split(sep).join('/')}`);
}

function partsOf(json: GLTF.IGLTF): unknown {
  return {
    nodes: json.nodes?.map((node: GLTF.INode): unknown => [node.name, node.mesh, node.skin, node.children]),
    skins: json.skins?.map((skin: GLTF.ISkin): unknown => skin.joints),
    materials: json.materials?.map((material: GLTF.IMaterial): unknown => [material.name, material.alphaMode, material.doubleSided]),
    meshes: json.meshes?.map((mesh: GLTF.IMesh): unknown => [mesh.name, mesh.extras, mesh.primitives.map((part: GLTF.IMeshPrimitive): unknown => [part.material, part.targets?.length, Object.keys(part.attributes).toSorted(), json.accessors?.[part.attributes['POSITION'] ?? -1]?.count])]),
  };
}

void test('every phone copy was made from the model it stands for, and nothing else lies in its folder', async (): Promise<void> => {
  const io: NodeIO = await modelFiles();
  assert.deepEqual(modelsUnder(PHONE_MODELS.folder).toSorted(), PHONE_COPIED.map(phoneCopyOf).toSorted());
  await Promise.all(
    PHONE_COPIED.map(async (path: string): Promise<void> => {
      const { json } = await io.readAsJSON(onDisk(phoneCopyOf(path)));
      assert.equal(markOf(json), sourceMark(readFileSync(onDisk(path))), `the phone copy of ${path} is out of step: ${REFRESH}`);
    }),
  );
});

void test('a phone copy has the pieces, joints and expressions of its original, and no picture a phone would shrink', async (): Promise<void> => {
  const io: NodeIO = await modelFiles();
  await Promise.all(
    PHONE_COPIED.map(async (path: string): Promise<void> => {
      const copy: Uint8Array = readFileSync(onDisk(phoneCopyOf(path)));
      const [made, original] = await Promise.all([io.binaryToJSON(copy), io.readAsJSON(onDisk(path))]);
      assert.deepEqual(partsOf(made.json), partsOf(original.json), path);
      assert.equal(await largePictureBytes(io, copy, PHONE_MODELS.longestEdge), 0, path);
      assert.ok(copy.byteLength < statSync(onDisk(path)).size, `${path} gains nothing from its phone copy`);
    }),
  );
});

void test('no model carries a large picture stored without loss, which is many times the download for the same look', (): void => {
  const heavy: readonly string[] = modelsUnder(PHONE_MODELS.root).flatMap((path: string): string[] =>
    losslessPictures(readFileSync(onDisk(path)))
      .filter((picture: LosslessPicture): boolean => picture.bytes > LOSSLESS_MOST)
      .map((picture: LosslessPicture): string => `${path}: ${picture.name}`),
  );
  assert.deepEqual(heavy, [], `encode its pictures again with node tools/repack-models.ts 90 <model.glb>, then ${REFRESH}`);
});

void test('a model with heavy pictures has a phone copy', async (): Promise<void> => {
  const io: NodeIO = await modelFiles();
  const rest: readonly string[] = modelsUnder(PHONE_MODELS.root).filter((path: string): boolean => !path.startsWith(PHONE_MODELS.folder) && !PHONE_COPIED.includes(path));
  const weights: readonly number[] = await Promise.all(rest.map((path: string): Promise<number> => largePictureBytes(io, readFileSync(onDisk(path)), PHONE_MODELS.longestEdge)));
  const heavy: readonly string[] = rest.filter((_path: string, index: number): boolean => (weights[index] ?? 0) > COPY_FROM_BYTES);
  assert.deepEqual(heavy, [], `add these to PHONE_COPIED in src/mobile/phone-models.ts and ${REFRESH}`);
});
