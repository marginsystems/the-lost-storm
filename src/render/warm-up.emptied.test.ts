import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Object3D } from 'three';
import { BufferAttribute, BufferGeometry, Mesh, MeshStandardMaterial, PerspectiveCamera, Scene } from 'three';
import type { FramePacer } from './paced-work.ts';
import type { ShaderCompiler } from './warm-up.ts';
import { warmUp } from './warm-up.ts';

const PACER: FramePacer = { now: (): number => 0, next: (): Promise<void> => Promise.resolve() };

function morphing(): Mesh {
  const geometry: BufferGeometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(9), 3));
  geometry.morphAttributes.position = [new BufferAttribute(new Float32Array(9), 3)];
  return new Mesh(geometry, new MeshStandardMaterial());
}

void test('a stand-in whose shape was thrown away while the warm-up waited is skipped, and the rest are still drawn', async (): Promise<void> => {
  const gone: Mesh = morphing();
  const kept: Mesh = morphing();
  const drawn: Object3D[] = [];
  const compiler: ShaderCompiler = {
    compileAsync(target: Object3D): Promise<Object3D> {
      gone.geometry.attributes = {};
      return Promise.resolve(target);
    },
    drawOnce(target: Object3D): void {
      drawn.push(...target.children);
    },
    initTexture(): void {},
    strips: (): null => null,
  };
  await warmUp(compiler, new Scene(), new PerspectiveCamera(), [gone, kept], null, PACER);
  assert.ok(drawn.includes(kept));
  assert.ok(!drawn.includes(gone));
});
