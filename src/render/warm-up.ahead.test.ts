import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Material, Object3D } from 'three';
import { BufferAttribute, BufferGeometry, Group, Light, Mesh, MeshStandardMaterial, PerspectiveCamera, PointLight, Scene } from 'three';
import type { FramePacer } from './paced-work.ts';
import type { ShaderCompiler } from './warm-up.ts';
import { compileAhead, warmUp } from './warm-up.ts';

interface Built {
  readonly object: Object3D;
  readonly lights: number;
}

interface Bench {
  readonly compiler: ShaderCompiler;
  readonly built: Built[];
  readonly drawn: () => number;
  readonly most: () => number;
}

const always = (): boolean => true;

function mesh(material: Material): Mesh {
  return new Mesh(new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(9), 3)), material);
}

function bench(): Bench {
  const built: Built[] = [];
  let drawn: number = 0;
  let open: number = 0;
  let most: number = 0;
  return {
    built,
    drawn: (): number => drawn,
    most: (): number => most,
    compiler: {
      async compileAsync(target: Object3D): Promise<Object3D> {
        const lights: number = target.children.filter((child: Object3D): boolean => child instanceof Light).length;
        for (const object of target.children) if (object instanceof Mesh) built.push({ object, lights });
        open += 1;
        most = Math.max(most, open);
        await new Promise<void>((resolve: () => void): void => void setImmediate(resolve));
        open -= 1;
        return target;
      },
      drawOnce(): void {
        drawn += 1;
      },
      initTexture(): void {},
      strips: (): null => null,
    },
  };
}

function counted(frames: { count: number }): FramePacer {
  return {
    now: (): number => 0,
    next: (): Promise<void> => {
      frames.count += 1;
      return Promise.resolve();
    },
  };
}

void test('shaders built ahead use the lights of the next area, one a frame, one after the other, and nothing is drawn', async (): Promise<void> => {
  const scene: Scene = new Scene();
  scene.add(new PointLight());
  const items: Mesh[] = [mesh(new MeshStandardMaterial()), mesh(new MeshStandardMaterial()), mesh(new MeshStandardMaterial())];
  const seen: Bench = bench();
  const frames: { count: number } = { count: 0 };
  await compileAhead(seen.compiler, scene, [new PointLight(), new PointLight(), new PointLight()], items, new PerspectiveCamera(), counted(frames), always);
  assert.deepEqual(seen.built.map(({ object }: Built): Object3D => object), items);
  assert.deepEqual(seen.built.map(({ lights }: Built): number => lights), [3, 3, 3]);
  assert.deepEqual([frames.count, seen.most(), seen.drawn()], [3, 1, 0]);
});

void test('twenty copies of one piece are one shader', async (): Promise<void> => {
  const material: MeshStandardMaterial = new MeshStandardMaterial();
  const copies: Mesh[] = Array.from({ length: 20 }, (): Mesh => mesh(material));
  const seen: Bench = bench();
  await compileAhead(seen.compiler, new Scene(), [new PointLight()], copies, new PerspectiveCamera(), counted({ count: 0 }), always);
  assert.equal(seen.built.length, 1);
});

void test('the hero, built ahead for the next area, is not built again on arriving there, only drawn', async (): Promise<void> => {
  const scene: Scene = new Scene();
  const hero: Mesh = mesh(new MeshStandardMaterial());
  const area: Group = new Group();
  area.add(new PointLight());
  scene.add(hero, area);
  const seen: Bench = bench();
  await compileAhead(seen.compiler, scene, [new PointLight(), new PointLight()], [hero], new PerspectiveCamera(), counted({ count: 0 }), always);
  assert.equal(seen.built.length, 1);
  area.add(new PointLight());
  await warmUp(seen.compiler, scene, new PerspectiveCamera(), [], null, counted({ count: 0 }));
  assert.equal(seen.built.length, 1);
  assert.equal(seen.drawn(), 1);
});

void test('leaving the area stops the work at once', async (): Promise<void> => {
  const items: Mesh[] = Array.from({ length: 6 }, (): Mesh => mesh(new MeshStandardMaterial()));
  const seen: Bench = bench();
  await compileAhead(seen.compiler, new Scene(), [new PointLight()], items, new PerspectiveCamera(), counted({ count: 0 }), (): boolean => seen.built.length < 2);
  assert.equal(seen.built.length, 2);
});
