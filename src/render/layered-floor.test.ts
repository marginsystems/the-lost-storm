import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Texture, type BufferGeometry } from 'three';
import type { FloorArrays } from './floor-arrays.ts';
import { createFloorStack, floorQuad, shapedFloor, type FloorCorner, type FloorStack, type ShapedFloor } from './floor-stack.ts';
import { floorGeometry, keepFloorArrays } from './layered-floor.ts';

void test('only live floors rebuild their texture arrays after a graphics reset, including a failed attempt', (): void => {
  const canvas: EventTarget = new EventTarget();
  const history: string[] = [];
  let attempt: number = 0;
  const bake = (): FloorArrays => {
    attempt += 1;
    const id: number = attempt;
    if (id === 3) throw new Error('interrupted');
    return { colour: new Texture(), detail: new Texture(), size: 512, dispose: (): void => { history.push(`dispose ${id}`); } };
  };
  const release: () => void = keepFloorArrays(canvas, bake, (arrays: FloorArrays): void => {
    assert.equal(arrays.size, 512);
    history.push(`show ${attempt}`);
  }, (): void => { history.push('hidden'); });
  const restore = (): void => { canvas.dispatchEvent(new Event('webglcontextrestored')); };
  restore();
  restore();
  restore();
  release();
  restore();
  assert.deepEqual(history, ['show 1', 'dispose 1', 'show 2', 'dispose 2', 'hidden', 'show 4', 'dispose 4']);
});

const corner = (x: number, z: number): FloorCorner => ({ x, y: 0, z, nx: 0, ny: 1, nz: 0 });

void test('the floor binds the prepared vertex arrays directly and owns its culling groups', (): void => {
  const stack: FloorStack | null = createFloorStack(['stone'], ['dirt'], []);
  assert.ok(stack !== null);
  floorQuad(stack, [corner(0, 0), corner(1, 0), corner(0, 1), corner(1, 1)], [0, 0, 1, 0, 0, 1, 1, 1], [1, 1, 1, 1], 'stone', [[1, 0, 0, 1]], []);
  const floor: ShapedFloor = shapedFloor(stack);
  const first: BufferGeometry = floorGeometry(floor);
  const second: BufferGeometry = floorGeometry(floor);
  const arrays: Readonly<Record<string, Float32Array>> = {
    position: floor.positions, normal: floor.normals, uv: floor.uvs, floorShade: floor.shades, floorSolid: floor.solid,
    floorFringeLow: floor.fringeLow, floorFringeHigh: floor.fringeHigh, floorBlendLow: floor.blendLow, floorBlendHigh: floor.blendHigh,
  };
  for (const [name, array] of Object.entries(arrays)) {
    assert.equal(first.getAttribute(name).array, array);
    assert.equal(second.getAttribute(name).array, array);
    assert.notEqual(first.getAttribute(name), second.getAttribute(name));
  }
  first.addGroup(0, 3);
  first.dispose();
  assert.deepEqual(second.groups, []);
  assert.deepEqual(second.index?.array, Uint16Array.from(floor.indices));
  second.dispose();
});
