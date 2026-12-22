import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import type { IUniform } from 'three';
import { FrontSide, Mesh, MeshStandardMaterial, ShaderLib } from 'three';
import type { BufferAttribute, InterleavedBufferAttribute, Object3D } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, PropDef } from '../../sim/content/types.ts';
import { isLooseBed, layLooseBed, LOOSE_BED } from './loose-bed.ts';
import { patchPropShader, propLookKey } from './prop-surface.ts';
import type { PropLook, ShaderSource } from './prop-surface.ts';

const BED: PropLook = { tileMetres: 2, wet: 0.2, ground: 0, lift: true, bed: true };
const SOLID: PropLook = { tileMetres: 2, wet: 0.2, ground: 0, lift: true };
const MODELS: readonly string[] = ['puddle_a', 'puddle_b', 'puddle_c', 'moss_bank_a', 'moss_bank_b'];
const content: Content = loadContent();

function patched(look: PropLook): ShaderSource {
  const uniforms: Record<string, IUniform> = {};
  const shader: ShaderSource = { vertexShader: ShaderLib.physical.vertexShader, fragmentShader: ShaderLib.physical.fragmentShader, uniforms };
  patchPropShader(shader, look);
  return shader;
}

function isMesh(object: Object3D): object is Mesh {
  return object instanceof Mesh;
}

async function meshOf(model: string): Promise<Mesh> {
  const file: Buffer = readFileSync(new URL(`../../public/models/cave/${model}.glb`, import.meta.url));
  const loader: GLTFLoader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const gltf = await loader.parseAsync(new Uint8Array(file).buffer, '');
  const found: Mesh[] = [];
  gltf.scene.traverse((object: Object3D): void => {
    if (isMesh(object)) found.push(object);
  });
  const [mesh]: Mesh[] = found;
  assert.ok(mesh !== undefined && found.length === 1, model);
  return mesh;
}

void test('a loose bed fades its cover by its own height, breaks the edge with noise and never reaches the rim', (): void => {
  const { fragmentShader }: ShaderSource = patched(BED);
  assert.match(fragmentShader, /diffuseColor\.a \*= bedCover/);
  assert.match(fragmentShader, /bedSpread \+ \( bedGrain - 0\.5 \)/);
  assert.match(fragmentShader, /\* smoothstep\( 0\.0, [0-9.]+, bedSpread \)/);
  assert.ok(fragmentShader.indexOf('bedCover = ') < fragmentShader.indexOf('* propContact *'));
});

void test('a loose bed is laid over the terrain and turns its normals with the slope', (): void => {
  const { vertexShader }: ShaderSource = patched(BED);
  assert.match(vertexShader, /transformed\.y \+= bedDrop \/ bedSize;/);
  assert.match(vertexShader, /objectNormal = normalize\( objectNormal \+ transpose/);
  assert.ok(vertexShader.indexOf('mat4 bedWorld') < vertexShader.indexOf('bedDrop'));
});

void test('a solid prop keeps its own program and knows nothing of beds', (): void => {
  assert.notEqual(propLookKey(BED), propLookKey(SOLID));
  const { vertexShader, fragmentShader }: ShaderSource = patched(SOLID);
  assert.doesNotMatch(vertexShader, /bedSpread/i);
  assert.doesNotMatch(fragmentShader, /bedCover/);
});

void test('a bed is blended over the ground without hiding what overlaps it', (): void => {
  const material: MeshStandardMaterial = layLooseBed(new MeshStandardMaterial());
  assert.equal(material.transparent, true);
  assert.equal(material.depthWrite, false);
  assert.equal(material.side, FrontSide);
  assert.ok(material.polygonOffset && material.polygonOffsetFactor < 0);
});

void test('every ash, cinder, crust, pebble, puddle and moss patch is a loose bed', (): void => {
  for (const id of ['still_ash_bed', 'still_pebble_bed', 'lava_ash_drift_a', 'lava_ash_drift_b', 'lava_cinder_bed', 'lava_crust_patch', 'cave_pebble_bed', 'cave_puddle_a', 'cave_moss_a', 'hideout_moss_b']) {
    const def: PropDef | undefined = content.props.get(id);
    assert.ok(def !== undefined, id);
    for (const name of Object.keys(def.surfaces)) assert.ok(isLooseBed(new MeshStandardMaterial({ name })), `${id} ${name}`);
  }
});

void test('the patch models thin out to nothing at their rim and reach full cover inside', async (): Promise<void> => {
  const meshes: Mesh[] = await Promise.all(MODELS.map(meshOf));
  for (const [order, mesh] of meshes.entries()) {
    const model: string = MODELS[order] ?? '';
    assert.ok(mesh.material instanceof MeshStandardMaterial && isLooseBed(mesh.material), model);
    const at: BufferAttribute | InterleavedBufferAttribute = mesh.geometry.getAttribute('position');
    let furthest: number = 0;
    let rim: number = 0;
    let highest: number = 0;
    for (let index: number = 0; index < at.count; index += 1) {
      const reach: number = Math.hypot(at.getX(index), at.getZ(index));
      highest = Math.max(highest, at.getY(index));
      if (reach <= furthest) continue;
      furthest = reach;
      rim = at.getY(index);
    }
    assert.ok(Math.abs(rim) < 0.001, `${model} rim ${rim}`);
    assert.ok(highest >= LOOSE_BED.height - 0.001, `${model} highest ${highest}`);
  }
});
