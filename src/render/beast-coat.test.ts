import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BoxGeometry, Color, Group, IcosahedronGeometry, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import type { BufferAttribute, BufferGeometry, InterleavedBufferAttribute } from 'three';
import { unsafeGlsl } from '../../test/glsl-support.ts';
import type { RigCoat } from '../../sim/content/coat-types.ts';
import { COAT_ATTRIBUTE, COAT_DECLARE, COAT_SHADE, COAT_VERTEX, COAT_VERTEX_DECLARE, coatBody, coatUniforms, dulled } from './beast-coat.ts';
import type { CoatUniforms } from './beast-coat.ts';
import { OPEN_GATE } from './paced-work.ts';

type Attribute = BufferAttribute | InterleavedBufferAttribute;

const COAT: RigCoat = { kind: 'fur', dull: 0.2, pale: '#7d6c5c', depth: 0.8, marks: 0.1, rim: 0, bare: ['Tail'], eyes: { color: '#ff7a22', part: 'Eyes', at: null, size: 0 } };

async function coated(geometry: BufferGeometry, scale: number = 1): Promise<{ readonly mesh: Mesh; readonly before: BufferGeometry }> {
  const mesh: Mesh = new Mesh(geometry, new MeshStandardMaterial());
  const root: Group = new Group();
  root.add(mesh);
  await coatBody(root, scale, OPEN_GATE);
  return { mesh, before: geometry };
}

void test('a faceted ball comes out round: every normal points away from its middle', async (): Promise<void> => {
  const ball: BufferGeometry = new IcosahedronGeometry(1, 3);
  ball.computeVertexNormals();
  const { mesh, before } = await coated(ball);
  const position: Attribute = mesh.geometry.getAttribute('position');
  const normal: Attribute = mesh.geometry.getAttribute('normal');
  const [at, out]: readonly [Vector3, Vector3] = [new Vector3(), new Vector3()];
  for (let vertex: number = 0; vertex < position.count; vertex += 1) {
    at.fromBufferAttribute(position, vertex).normalize();
    out.fromBufferAttribute(normal, vertex);
    assert.ok(Math.abs(out.length() - 1) < 0.001);
    assert.ok(out.dot(at) > 0.99, String(out.dot(at)));
  }
  assert.notEqual(mesh.geometry, before);
  assert.equal(mesh.geometry.getAttribute('position'), before.getAttribute('position'));
});

void test('a hard corner stays hard', async (): Promise<void> => {
  const { mesh, before } = await coated(new BoxGeometry(1, 1, 1));
  const [was, now]: readonly [Attribute, Attribute] = [before.getAttribute('normal'), mesh.geometry.getAttribute('normal')];
  const [a, b]: readonly [Vector3, Vector3] = [new Vector3(), new Vector3()];
  for (let vertex: number = 0; vertex < was.count; vertex += 1) assert.ok(a.fromBufferAttribute(was, vertex).dot(b.fromBufferAttribute(now, vertex)) > 0.999);
});

void test('the pattern is laid in metres, so a small body does not wear giant fur', async (): Promise<void> => {
  const { mesh } = await coated(new BoxGeometry(2, 2, 2), 0.25);
  const rest: Attribute = mesh.geometry.getAttribute(COAT_ATTRIBUTE);
  for (let vertex: number = 0; vertex < rest.count; vertex += 1) assert.equal(Math.abs(rest.getX(vertex)), 0.25);
});

function part(name: string): CoatUniforms {
  return coatUniforms(COAT, { name }, '#ffffff');
}

void test('each part of a body is told what it is', (): void => {
  const kinds: readonly number[] = ['Main', 'Tail', 'Eyes'].map((name: string): number => part(name).uCoat.value.y);
  assert.deepEqual(kinds, [0, 1, 2]);
});

void test('a dulled colour keeps its brightness', (): void => {
  const grey: Color = dulled(new Color(0.5, 0.25, 0.1), 1);
  assert.ok(Math.abs(grey.r - grey.b) < 0.0001);
  assert.ok(Math.abs(grey.r - 0.3085) < 0.0001);
});

void test('the coat is drawn with safe shader text', (): void => {
  for (const source of [COAT_VERTEX_DECLARE, COAT_VERTEX, COAT_DECLARE, COAT_SHADE]) {
    assert.deepEqual(unsafeGlsl(source), []);
    assert.equal(source.split('(').length, source.split(')').length);
    assert.equal(source.split('{').length, source.split('}').length);
    assert.doesNotMatch(source, /(?<![\w.])\d+(?![\w.])/);
  }
});
