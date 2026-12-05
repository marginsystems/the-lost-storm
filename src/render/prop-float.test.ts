import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BoxGeometry, DynamicDrawUsage, InstancedMesh, Matrix4, MeshBasicMaterial, Vector3 } from 'three';
import { createPropFloat } from './prop-float.ts';

void test('floating instances stay near their authored positions, retain their swept bounds, and return to the same phase', (): void => {
  const geometry: BoxGeometry = new BoxGeometry(1.3, 0.3, 0.4);
  const material: MeshBasicMaterial = new MeshBasicMaterial();
  const mesh: InstancedMesh = new InstancedMesh(geometry, material, 2);
  const child: Matrix4 = new Matrix4().makeTranslation(0.4, 0, 0.7);
  const rest: Matrix4[] = [new Matrix4().makeTranslation(15, 2, 10), new Matrix4().makeTranslation(17, 2, 11).scale(new Vector3(2, 2, 2))];
  const restMatrices: Matrix4[] = rest.map((matrix: Matrix4): Matrix4 => matrix.clone().multiply(child));
  for (const [index, matrix] of restMatrices.entries()) mesh.setMatrixAt(index, matrix);
  mesh.computeBoundingSphere();
  const bounds = mesh.boundingSphere;
  assert.ok(bounds !== null);
  const staticRadius: number = bounds.radius;
  const update = createPropFloat(mesh, rest, child);
  assert.equal(mesh.instanceMatrix.usage, DynamicDrawUsage);
  assert.ok(bounds.radius > staticRadius);
  const matrix: Matrix4 = new Matrix4();
  const vertex: Vector3 = new Vector3();
  const positions = geometry.getAttribute('position');
  update(0);
  mesh.getMatrixAt(0, matrix);
  const start: Matrix4 = matrix.clone();
  update(3);
  mesh.getMatrixAt(0, matrix);
  assert.ok(!matrix.equals(start));
  for (let time: number = 0; time < 30; time += 0.25) {
    update(time);
    for (const [index, staticMatrix] of restMatrices.entries()) {
      mesh.getMatrixAt(index, matrix);
      assert.ok(vertex.setFromMatrixPosition(matrix).distanceTo(new Vector3().setFromMatrixPosition(staticMatrix)) < 0.6);
      for (let point: number = 0; point < positions.count; point += 1) {
        assert.ok(bounds.containsPoint(vertex.fromBufferAttribute(positions, point).applyMatrix4(matrix)));
      }
    }
  }
  update(0);
  mesh.getMatrixAt(0, matrix);
  assert.ok(matrix.equals(start));
  for (const [index, placement] of rest.entries()) assert.ok(placement.clone().multiply(child).equals(restMatrices[index] ?? matrix));
  mesh.dispose();
  geometry.dispose();
  material.dispose();
});
