import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BoxGeometry, BufferAttribute, BufferGeometry, InterleavedBuffer, InterleavedBufferAttribute, SphereGeometry, Vector3 } from 'three';
import { boxUv, facingAxis, withBoxUvs } from './box-uv.ts';

const SCALE: Vector3 = new Vector3(2, 3, 1.5);

function bare(geometry: BufferGeometry): BufferGeometry {
  geometry.deleteAttribute('uv');
  return geometry;
}

function drawn(geometry: BufferGeometry, name: string): number[][] {
  const attribute = geometry.getAttribute(name);
  const corners: number = geometry.index === null ? attribute.count : geometry.index.count;
  return Array.from({ length: corners }, (_: unknown, at: number): number[] => {
    const vertex: number = geometry.index === null ? at : geometry.index.getX(at);
    return Array.from({ length: attribute.itemSize }, (_item: unknown, item: number): number => attribute.getComponent(vertex, item));
  });
}

function projected(geometry: BufferGeometry): number[][] {
  const places: Vector3[] = drawn(geometry, 'position').map((place: number[]): Vector3 => new Vector3().fromArray(place).multiply(SCALE));
  return places.map((place: Vector3, at: number): number[] => {
    const [a, b, c]: Vector3[] = places.slice(at - (at % 3), at - (at % 3) + 3);
    assert.ok(a !== undefined && b !== undefined && c !== undefined);
    return boxUv(place, facingAxis(b.clone().sub(a).cross(c.clone().sub(a)))).map(Math.fround);
  });
}

void test('a projected model draws the same corners as before, in the same order, each with the place on its own face', (): void => {
  for (const source of [bare(new SphereGeometry(1, 12, 8)), bare(new BoxGeometry(1, 2, 3, 2, 2, 2))]) {
    const made: BufferGeometry = withBoxUvs(source, SCALE);
    assert.deepEqual(drawn(made, 'position'), drawn(source, 'position'));
    assert.deepEqual(drawn(made, 'normal'), drawn(source, 'normal'));
    assert.deepEqual(drawn(made, 'uv'), projected(source));
  }
});

void test('triangles that meet on one side of the box still share their corner, so it is worked out once', (): void => {
  const sphere: BufferGeometry = bare(new SphereGeometry(1, 24, 16));
  const corners: number = sphere.index?.count ?? 0;
  const before: number = sphere.getAttribute('position').count;
  const after: number = withBoxUvs(sphere, SCALE).getAttribute('position').count;
  assert.ok(after >= before && after < before * 1.4, `${before} corners became ${after}`);
  assert.ok(after < corners / 3, `${after} corners for ${corners} drawn`);
  assert.equal(withBoxUvs(bare(new BoxGeometry(1, 1, 1)), SCALE).getAttribute('position').count, 24);
});

void test('a corner between two sides of the box is stored once for each side', (): void => {
  const eaves: BufferGeometry = new BufferGeometry();
  eaves.setAttribute('position', new BufferAttribute(new Float32Array([0, 0, 0, 0, 0, 1, 1, 0, 0, 0, -1, 0]), 3));
  eaves.setIndex([0, 1, 2, 0, 2, 3]);
  const made: BufferGeometry = withBoxUvs(eaves, SCALE);
  assert.equal(made.getAttribute('position').count, 6);
  assert.deepEqual(drawn(made, 'uv'), projected(eaves));
});

void test('packed corners keep their packing, and the runs for each material stay where they were', (): void => {
  const source: BufferGeometry = bare(new BoxGeometry(1, 1, 1));
  const normal = source.getAttribute('normal');
  const packed: Int8Array = new Int8Array(normal.count * 4);
  for (let vertex: number = 0; vertex < normal.count; vertex += 1) {
    for (let item: number = 0; item < 3; item += 1) packed[vertex * 4 + item] = normal.getComponent(vertex, item) * 127;
  }
  source.setAttribute('normal', new InterleavedBufferAttribute(new InterleavedBuffer(packed, 4), 3, 0, true));
  const made: BufferGeometry = withBoxUvs(source, SCALE);
  const kept = made.getAttribute('normal');
  assert.equal(kept.normalized, true);
  assert.ok(kept.array instanceof Int8Array);
  assert.deepEqual(drawn(made, 'normal'), drawn(source, 'normal'));
  assert.equal(made.groups.length, 6);
  assert.deepEqual(made.groups, source.groups);
});

void test('a model whose corners were never shared is drawn from the arrays it came with', (): void => {
  const loose: BufferGeometry = bare(new BoxGeometry(1, 1, 1).toNonIndexed());
  const made: BufferGeometry = withBoxUvs(loose, SCALE);
  assert.equal(made, loose);
  assert.equal(made.index, null);
  assert.deepEqual(drawn(made, 'uv'), projected(loose));
});
