import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Bone, BufferGeometry, Float32BufferAttribute, Group, MeshBasicMaterial, Skeleton, SkinnedMesh, Uint16BufferAttribute, Vector3 } from 'three';
import type { RigCloth } from '../../sim/content/rig-types.ts';
import { must } from '../../test/support.ts';
import { CLOTH_PANEL, hangPanels, panelBone, panelChains } from './cloth-panels.ts';

const CLOTH: RigCloth = {
  panels: [{ bone: 'pelvis', from: [-0.12, 0.2, 0.1], to: [0.12, 1, 0.2], rows: 4 }],
  hang: { stiffness: 3, tipStiffness: 1, damping: 1, drag: 1, gravity: 1, wind: 0, radius: 0.02, maxAngleDegrees: 120 },
  colliders: [],
};
const POINTS: readonly (readonly [number, number, number])[] = [[0, 1.1, 0.15], [-0.1, 0.95, 0.15], [0.1, 0.6, 0.15], [0, 0.4, 0.15], [0, 0.2, 0.15], [0, 0.6, 0]];

function body(): { readonly root: Group; readonly mesh: SkinnedMesh; readonly pelvis: Bone } {
  const root: Group = new Group();
  const pelvis: Bone = new Bone();
  pelvis.name = 'pelvis';
  pelvis.position.set(0, 1.1, 0);
  pelvis.rotation.set(0.4, 0, 0);
  root.add(pelvis);
  root.updateMatrixWorld(true);
  const geometry: BufferGeometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(POINTS.flat(), 3));
  geometry.setAttribute('skinIndex', new Uint16BufferAttribute(POINTS.flatMap((): number[] => [0, 0, 0, 0]), 4));
  geometry.setAttribute('skinWeight', new Float32BufferAttribute(POINTS.flatMap((): number[] => [1, 0, 0, 0]), 4));
  const mesh: SkinnedMesh = new SkinnedMesh(geometry, new MeshBasicMaterial());
  root.add(mesh);
  mesh.bind(new Skeleton([pelvis]));
  return { root, mesh, pelvis };
}

function drawn(mesh: SkinnedMesh, vertex: number): Vector3 {
  return mesh.localToWorld(mesh.getVertexPosition(vertex, new Vector3()));
}

function sharesOf(mesh: SkinnedMesh, vertex: number): Map<string, number> {
  const joints = mesh.geometry.getAttribute('skinIndex');
  const weights = mesh.geometry.getAttribute('skinWeight');
  const shares: Map<string, number> = new Map<string, number>();
  for (let slot: number = 0; slot < CLOTH_PANEL.slots; slot += 1) {
    const weight: number = weights.getComponent(vertex, slot);
    const name: string = must(mesh.skeleton.bones[joints.getComponent(vertex, slot)], 'joint').name;
    if (weight > 0) shares.set(name, (shares.get(name) ?? 0) + weight);
  }
  return shares;
}

void test('hanging a panel moves no point of the body while it stands as modelled', (): void => {
  const { root, mesh } = body();
  hangPanels(root, CLOTH);
  root.updateMatrixWorld(true);
  POINTS.forEach(([x, y, z], vertex: number): void => assert.ok(drawn(mesh, vertex).distanceTo(new Vector3(x, y, z)) < 1e-5, `point ${vertex}`));
});

void test('only the cloth is handed to the new joints, and every point still adds up to one', (): void => {
  const { root, mesh } = body();
  hangPanels(root, CLOTH);
  POINTS.forEach((_point, vertex: number): void => {
    const total: number = [...sharesOf(mesh, vertex).values()].reduce((sum: number, share: number): number => sum + share, 0);
    assert.ok(Math.abs(total - 1) < 1e-5, `point ${vertex} adds up to ${total}`);
  });
  assert.deepEqual([...sharesOf(mesh, 0).keys()], ['pelvis']);
  assert.deepEqual([...sharesOf(mesh, 5).keys()], ['pelvis']);
  assert.ok(!sharesOf(mesh, 4).has('pelvis'));
  assert.ok((sharesOf(mesh, 4).get(panelBone(0, 0, 3)) ?? 0) > 0.4);
  assert.ok((sharesOf(mesh, 2).get(panelBone(0, 1, 1)) ?? 0) > 0.4);
});

void test('the panel bends at its rows when a joint in it turns', (): void => {
  const { root, mesh } = body();
  hangPanels(root, CLOTH);
  must(root.getObjectByName(panelBone(0, 0, 2)), 'row').rotateX(0.5);
  must(root.getObjectByName(panelBone(0, 1, 2)), 'row').rotateX(0.5);
  root.updateMatrixWorld(true);
  assert.ok(drawn(mesh, 1).distanceTo(new Vector3(-0.1, 0.95, 0.15)) < 1e-5);
  assert.ok(drawn(mesh, 4).distanceTo(new Vector3(0, 0.2, 0.15)) > 0.1);
});

void test('a curved panel hands each point to the two columns it lies between', (): void => {
  const { root, mesh } = body();
  const [panel] = CLOTH.panels;
  hangPanels(root, { ...CLOTH, panels: [{ ...must(panel, 'panel'), columns: [[-0.1, 0.15], [0, 0.15], [0.1, 0.15]] }] });
  const right: readonly string[] = [...sharesOf(mesh, 2).keys()];
  assert.ok(right.length > 0 && right.every((name: string): boolean => name.startsWith(panelBone(0, 2, 0).slice(0, -1))), right.join(' '));
  const middle: readonly string[] = [...sharesOf(mesh, 4).keys()];
  assert.ok(middle.length > 0 && middle.every((name: string): boolean => name.startsWith(panelBone(0, 1, 0).slice(0, -1))), middle.join(' '));
  root.updateMatrixWorld(true);
  POINTS.forEach(([x, y, z], vertex: number): void => assert.ok(drawn(mesh, vertex).distanceTo(new Vector3(x, y, z)) < 1e-5, `point ${vertex}`));
});

void test('a narrow strip may hang from a single column', (): void => {
  const { root, mesh } = body();
  const [panel] = CLOTH.panels;
  const strip: RigCloth = { ...CLOTH, panels: [{ ...must(panel, 'panel'), columns: [[0, 0.15]] }] };
  hangPanels(root, strip);
  assert.deepEqual(panelChains(strip), [[0, 1, 2, 3].map((row: number): string => panelBone(0, 0, row))]);
  assert.ok((sharesOf(mesh, 4).get(panelBone(0, 0, 3)) ?? 0) > 0.9);
});

void test('a panel has one chain of joints down each side', (): void => {
  assert.deepEqual(panelChains(CLOTH), [0, 1].map((side: number): string[] => [0, 1, 2, 3].map((row: number): string => panelBone(0, side, row))));
});
