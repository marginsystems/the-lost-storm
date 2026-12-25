import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BufferAttribute, BufferGeometry, Group, InterleavedBuffer, InterleavedBufferAttribute, Mesh } from 'three';
import { missingLines, threeSource } from '../../test/three-source-support.ts';
import { readAsWhole, realAttribute, realGeometry } from './real-numbers.ts';

void test('joints and packed positions stored as whole numbers become floats with the same values', (): void => {
  for (const array of [new Uint8Array([3, 0, 7, 255]), new Uint16Array([3, 0, 7, 65535]), new Int16Array([3, 0, -7, 32767])]) {
    const whole: BufferAttribute = new BufferAttribute(array, 4);
    assert.ok(readAsWhole(whole));
    const real = realAttribute(whole);
    assert.ok(!readAsWhole(real));
    assert.deepEqual([...real.array], [...array]);
    assert.equal(real.itemSize, 4);
    assert.equal(real.count, 1);
  }
});

void test('a value packed between others in one buffer is read from its own place', (): void => {
  const packed: InterleavedBuffer = new InterleavedBuffer(new Uint16Array([1, 2, 3, 90, 4, 5, 6, 91]), 4);
  assert.deepEqual([...realAttribute(new InterleavedBufferAttribute(packed, 3, 0, false)).array], [1, 2, 3, 4, 5, 6]);
  assert.deepEqual([...realAttribute(new InterleavedBufferAttribute(packed, 1, 3, false)).array], [90, 91]);
});

void test('floats and shares of a whole keep the memory they have', (): void => {
  for (const kept of [new BufferAttribute(new Float32Array(4), 4), new BufferAttribute(new Uint8Array(4), 4, true), new BufferAttribute(new Int16Array(4), 4, true)]) {
    assert.ok(!readAsWhole(kept));
    assert.equal(realAttribute(kept), kept);
  }
});

void test('two meshes that share their joints still share them', (): void => {
  const joints: BufferAttribute = new BufferAttribute(new Uint8Array([1, 0, 0, 0]), 4);
  const weights: BufferAttribute = new BufferAttribute(new Uint8Array([255, 0, 0, 0]), 4, true);
  const scene: Group = new Group();
  for (let part: number = 0; part < 2; part += 1) scene.add(new Mesh(new BufferGeometry().setAttribute('skinIndex', joints).setAttribute('skinWeight', weights)));
  realGeometry([scene]);
  const [first, second] = scene.children.flatMap((child): BufferGeometry[] => (child instanceof Mesh && child.geometry instanceof BufferGeometry ? [child.geometry] : []));
  assert.ok(first !== undefined && second !== undefined);
  assert.notEqual(first.getAttribute('skinIndex'), joints);
  assert.equal(first.getAttribute('skinIndex'), second.getAttribute('skinIndex'));
  assert.equal(first.getAttribute('skinWeight'), weights);
});

void test('three.js still declares the joints as floats and hands whole numbers over as they are', (): void => {
  assert.deepEqual(missingLines(threeSource('renderers', 'webgl', 'WebGLProgram.js'), ["'	attribute vec4 skinIndex;',"]), []);
  assert.deepEqual(missingLines(threeSource('renderers', 'webgl', 'WebGLBindingStates.js'), ['const integer = ( type === gl.INT || type === gl.UNSIGNED_INT || geometryAttribute.gpuType === IntType );']), []);
});
