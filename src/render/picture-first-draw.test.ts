import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Material, Object3D } from 'three';
import { BufferAttribute, BufferGeometry, Group, InterleavedBuffer, InterleavedBufferAttribute, Mesh, MeshStandardMaterial, OrthographicCamera, RedFormat, RGFormat, Scene, SRGBColorSpace, Texture } from 'three';
import type { FirstDrawRenderer, FirstDraws } from './picture-first-draw.ts';
import { createFirstDraws, layoutOf, oneTriangle, withBlankTextures } from './picture-first-draw.ts';

interface Program {
  ready: boolean;
  isReady(): boolean;
}

interface Drawn {
  readonly material: Material;
  readonly map: unknown;
  readonly corners: number;
}

function program(ready: boolean): Program {
  const made: Program = { ready, isReady: (): boolean => made.ready };
  return made;
}

function isGeometry(value: unknown): value is BufferGeometry {
  return value instanceof BufferGeometry;
}

function solid(corners: number = 6): BufferGeometry {
  const geometry: BufferGeometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(corners * 3).fill(2), 3));
  geometry.setAttribute('uv', new BufferAttribute(new Uint16Array(corners * 2).fill(7), 2, true));
  geometry.setIndex(new BufferAttribute(new Uint16Array([5, 4, 3, 2, 1, 0]), 1));
  return geometry;
}

function studio(programs: ReadonlyMap<Material, Program>): { readonly renderer: FirstDrawRenderer; readonly drawn: Drawn[] } {
  const drawn: Drawn[] = [];
  const renderer: FirstDrawRenderer = {
    properties: { get: (object: unknown): unknown => ({ currentProgram: [...programs].find(([material]: [Material, Program]): boolean => material === object)?.[1] ?? null }) },
    render: (scene: Object3D): void => scene.traverse((node: Object3D): void => {
      if (!(node instanceof Mesh)) return;
      const material: unknown = node.material;
      const geometry: unknown = node.geometry;
      if (material instanceof MeshStandardMaterial && isGeometry(geometry)) drawn.push({ material, map: material.map, corners: geometry.getAttribute('position').count });
    }),
  };
  return { renderer, drawn };
}

const camera: OrthographicCamera = new OrthographicCamera();

void test('one triangle keeps the vertex layout and the kind of index', (): void => {
  const whole: BufferGeometry = solid();
  const shared: InterleavedBuffer = new InterleavedBuffer(new Float32Array(48).fill(3), 8);
  whole.setAttribute('normal', new InterleavedBufferAttribute(shared, 3, 0));
  whole.setAttribute('tangent', new InterleavedBufferAttribute(shared, 4, 3));
  const small: BufferGeometry = oneTriangle(whole);
  assert.equal(layoutOf(small), layoutOf(whole));
  assert.equal(small.getAttribute('position').count, 3);
  assert.equal(small.index?.count, 3);
  assert.ok(small.index.array instanceof Uint16Array);
  assert.deepEqual([...small.getAttribute('position').array], [0, 0, 0, 0, 0, 0, 0, 0, 0]);
  const normal: unknown = small.getAttribute('normal');
  const tangent: unknown = small.getAttribute('tangent');
  assert.ok(normal instanceof InterleavedBufferAttribute && tangent instanceof InterleavedBufferAttribute);
  assert.equal(normal.data, tangent.data);
});

void test('a layout tells number types, sizes and normalizing apart', (): void => {
  const plain: string = layoutOf(solid());
  const other: BufferGeometry = solid();
  other.setAttribute('uv', new BufferAttribute(new Float32Array(12), 2));
  assert.notEqual(layoutOf(other), plain);
  assert.equal(layoutOf(solid(9)), plain);
});

void test('a material gets its own textures back, even when the draw fails', (): void => {
  const map: Texture = new Texture();
  const material: MeshStandardMaterial = new MeshStandardMaterial({ map });
  const blank: Texture = new Texture();
  assert.throws((): void => withBlankTextures(material, (): Texture => blank, (): void => {
    assert.equal(material.map, blank);
    throw new Error('lost');
  }), /lost/);
  assert.equal(material.map, map);
});

void test('each ready shader is drawn once, one a call, with blank textures', (): void => {
  const map: Texture = new Texture();
  map.channel = 1;
  map.colorSpace = SRGBColorSpace;
  const steel: MeshStandardMaterial = new MeshStandardMaterial({ map });
  const brass: MeshStandardMaterial = new MeshStandardMaterial();
  const slow: MeshStandardMaterial = new MeshStandardMaterial();
  const late: Program = program(false);
  const { renderer, drawn } = studio(new Map<Material, Program>([[slow, late], [steel, program(true)], [brass, program(true)]]));
  const draws: FirstDraws = createFirstDraws(renderer);
  const scene: Scene = new Scene();
  let done: number = 0;
  const finished = (): void => {
    done += 1;
  };
  draws.note(new Group().add(new Mesh(solid(), slow), new Mesh(solid(), steel), new Mesh(solid(9), steel), new Mesh(solid(), brass)), finished);
  assert.equal(draws.draw(scene, camera), true);
  assert.equal(draws.draw(scene, camera), true);
  assert.equal(draws.draw(scene, camera), false);
  assert.deepEqual(drawn.map((entry: Drawn): Material => entry.material), [steel, brass]);
  assert.equal(done, 0);
  const shown: unknown = drawn[0]?.map;
  assert.ok(shown instanceof Texture && shown !== map);
  assert.deepEqual([shown.channel, shown.colorSpace, drawn[0]?.corners], [1, SRGBColorSpace, 3]);
  assert.equal(steel.map, map);
  late.ready = true;
  assert.equal(draws.draw(scene, camera), true);
  assert.equal(done, 1);
  assert.equal(scene.children.length, 0);
  draws.note(new Group().add(new Mesh(solid(), steel)), finished);
  assert.equal(done, 2);
  assert.equal(draws.draw(scene, camera), false);
});

void test('a two-channel texture stays two-channel, since the shader depends on it', (): void => {
  for (const format of [RGFormat, RedFormat] as const) {
    const map: Texture = new Texture();
    map.format = format;
    const material: MeshStandardMaterial = new MeshStandardMaterial({ map });
    const { renderer, drawn } = studio(new Map<Material, Program>([[material, program(true)]]));
    const draws: FirstDraws = createFirstDraws(renderer);
    draws.note(new Mesh(solid(), material), (): void => undefined);
    draws.draw(new Scene(), camera);
    const shown: unknown = drawn[0]?.map;
    assert.ok(shown instanceof Texture);
    assert.equal(shown.format, format);
  }
});

void test('closing lets go of what was never drawn', (): void => {
  const material: MeshStandardMaterial = new MeshStandardMaterial();
  const { renderer, drawn } = studio(new Map<Material, Program>([[material, program(false)]]));
  const draws: FirstDraws = createFirstDraws(renderer);
  let done: number = 0;
  draws.note(new Mesh(solid(), material), (): void => {
    done += 1;
  });
  draws.dispose();
  assert.equal(done, 1);
  assert.equal(draws.draw(new Scene(), camera), false);
  assert.equal(drawn.length, 0);
});
