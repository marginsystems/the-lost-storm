import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Material, Object3D } from 'three';
import { BufferAttribute, BufferGeometry, Mesh, MeshBasicMaterial, MeshStandardMaterial, PerspectiveCamera, PointLight, Scene } from 'three';
import type { FramePacer } from './paced-work.ts';
import type { ShaderCompiler } from './warm-up.ts';
import { compileAhead, drawAhead } from './warm-up.ts';

const PACER: FramePacer = { now: (): number => 0, next: (): Promise<void> => Promise.resolve() };
const always = (): boolean => true;

interface Seen {
  readonly material: Material;
  readonly version: number;
}

interface Bench {
  readonly compiler: ShaderCompiler;
  readonly built: Seen[];
  readonly drawn: Seen[];
}

function mesh(material: Material): Mesh {
  return new Mesh(new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(9), 3)), material);
}

function looksOf(target: Object3D): Seen[] {
  const found: Seen[] = [];
  target.traverseVisible((object: Object3D): void => {
    if (!(object instanceof Mesh)) return;
    const material: unknown = object.material;
    if (material instanceof MeshBasicMaterial || material instanceof MeshStandardMaterial) found.push({ material, version: material.version });
  });
  return found;
}

function bench(): Bench {
  const built: Seen[] = [];
  const drawn: Seen[] = [];
  return {
    built,
    drawn,
    compiler: {
      compileAsync(target: Object3D): Promise<Object3D> {
        built.push(...looksOf(target));
        return Promise.resolve(target);
      },
      drawOnce(target: Object3D): void {
        drawn.push(...looksOf(target));
      },
      initTexture(): void {},
      strips: (): null => null,
    },
  };
}

void test('a look without lights that is built ahead picks its shader again in the next frame, one with lights does so by itself', async (): Promise<void> => {
  const scene: Scene = new Scene();
  const shadow: Mesh = mesh(new MeshBasicMaterial());
  const wall: Mesh = mesh(new MeshStandardMaterial());
  scene.add(shadow, wall);
  const { compiler, built } = bench();
  await compileAhead(compiler, scene, [new PointLight()], [shadow, wall], new PerspectiveCamera(), PACER, always);
  const changed: readonly number[] = built.map(({ material, version }: Seen): number => material.version - version);
  assert.deepEqual(built.map(({ material }: Seen): Material => material), [shadow.material, wall.material]);
  assert.deepEqual(changed, [1, 0]);
});

void test('drawing such a look ahead picks the shader of the next area, and the frame after it the one on screen', async (): Promise<void> => {
  const scene: Scene = new Scene();
  const material: MeshBasicMaterial = new MeshBasicMaterial();
  const shadow: Mesh = mesh(material);
  scene.add(shadow);
  const { compiler, drawn } = bench();
  const onScreen: number = material.version;
  await drawAhead(compiler, scene, [new PointLight()], [shadow], new PerspectiveCamera(), PACER, always);
  assert.deepEqual(drawn, [{ material, version: onScreen + 1 }]);
  assert.equal(material.version, onScreen + 2);
});
