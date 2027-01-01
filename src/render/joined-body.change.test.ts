import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { BufferGeometry } from 'three';
import { Bone, BufferAttribute, Frustum, Group, Matrix4, MeshStandardMaterial, PlaneGeometry, Scene, Skeleton, SkinnedMesh } from 'three';
import { drained } from '../../sim/work.ts';
import { must } from '../../test/support.ts';
import type { BodyDraws } from '../settings/settings.ts';
import { emptyCorners } from './corner-paint.ts';
import { PICTURES } from './corner-picture.ts';
import type { JoinedBody, JoinPart } from './joined-body.ts';
import { bodiesAhead, bodyDraws, createJoinedBody, drawBodies, JOINED_BODY, joinWaiting } from './joined-body.ts';
import { createCasterCache } from './shadow-caster.ts';
import { cullCrowdSkins, drawPosedSkins } from './skin-sight.ts';

interface Stand {
  readonly scene: Scene;
  readonly seat: Group;
  readonly body: JoinedBody;
}

function part(name: string, seat: Group, bones: Skeleton): JoinPart {
  const geometry: BufferGeometry = new PlaneGeometry();
  const count: number = must(geometry.attributes['position'], 'position').count;
  geometry.setAttribute('skinIndex', new BufferAttribute(new Uint16Array(count * 4), 4)).setAttribute('skinWeight', new BufferAttribute(new Float32Array(count * 4).fill(0.25), 4));
  const material: MeshStandardMaterial = new MeshStandardMaterial();
  const mesh: SkinnedMesh = new SkinnedMesh(geometry, material);
  mesh.name = name;
  mesh.frustumCulled = false;
  mesh.bind(bones);
  seat.add(mesh);
  return { mesh, piece: { geometry, material, look: { trim: null, skin: false, eye: false, worn: false }, ranges: null, placed: null } };
}

function shape(bones: Skeleton): SkinnedMesh {
  const mesh: SkinnedMesh = new SkinnedMesh(emptyCorners(), new MeshStandardMaterial());
  mesh.name = JOINED_BODY.mark;
  mesh.visible = false;
  mesh.frustumCulled = false;
  mesh.bind(bones);
  return mesh;
}

function stand(names: readonly string[] = ['skin', 'coat']): Stand {
  const scene: Scene = new Scene();
  const seat: Group = new Group();
  scene.add(seat);
  const bones: Skeleton = new Skeleton([new Bone()]);
  const parts: readonly JoinPart[] = names.map((name: string): JoinPart => part(name, seat, bones));
  const body: JoinedBody = createJoinedBody({ shape: (): SkinnedMesh => shape(bones), seat, cache: createCasterCache(), pictures: PICTURES, parts: (): readonly JoinPart[] => parts });
  body.join();
  drained(joinWaiting());
  return { scene, seat, body };
}

function coming({ scene }: Stand, as: BodyDraws): readonly SkinnedMesh[] {
  const now: BodyDraws = bodyDraws();
  drawBodies(as);
  try {
    return bodiesAhead(scene);
  } finally {
    drawBodies(now);
  }
}

function turnTo({ body }: Stand, as: BodyDraws): void {
  drawBodies(as);
  body.step();
  drained(joinWaiting());
}

function drawnFrom({ scene, seat }: Stand, x: number): readonly boolean[] {
  const view: Frustum = new Frustum().setFromProjectionMatrix(new Matrix4().makeOrthographic(x - 1, x + 1, 1, -1, -10, 10));
  const found: boolean[] = [];
  scene.updateMatrixWorld(true);
  drawPosedSkins((): void => {
    for (const child of seat.children) if (child instanceof SkinnedMesh) found.push(!child.frustumCulled || child.intersectsFrustum(view));
  });
  return found;
}

function namesOf(objects: readonly { readonly name: string }[]): readonly string[] {
  return objects.map(({ name }: { readonly name: string }): string => name);
}

function drawnAs(as: BodyDraws, name: string, run: () => void): void {
  void test(name, (): void => {
    drawBodies(as);
    try {
      run();
    } finally {
      drawBodies('pieces');
    }
  });
}

drawnAs('joined', 'before a level that draws pieces, a joined body hands over the pieces it keeps out of the scene', (): void => {
  const own: Stand = stand();
  assert.deepEqual(namesOf(own.seat.children), [JOINED_BODY.mark]);
  assert.deepEqual(namesOf(coming(own, 'pieces')), ['skin', 'coat']);
  assert.deepEqual(namesOf(own.seat.children), [JOINED_BODY.mark]);
  assert.equal(coming(own, 'joined').length, 0);
});

drawnAs('pieces', 'before a level that joins bodies, a body hands over the one shape it will be drawn as', (): void => {
  const own: Stand = stand();
  const ahead: readonly SkinnedMesh[] = coming(own, 'joined');
  assert.deepEqual(namesOf(ahead), [JOINED_BODY.mark]);
  assert.deepEqual(namesOf(own.seat.children), ['skin', 'coat']);
  assert.ok(coming(own, 'joined')[0] === ahead[0]);
  assert.equal(coming(own, 'pieces').length, 0);
  turnTo(own, 'joined');
  assert.equal(own.seat.children.length, 1);
  assert.ok(own.seat.children[0] === ahead[0]);
});

drawnAs('pieces', 'a body with nothing to join, one out of sight and one that left hand over nothing', (): void => {
  const bare: Stand = stand(['skin']);
  assert.equal(coming(bare, 'joined').length, 0);
  const hidden: Stand = stand();
  hidden.seat.visible = false;
  assert.equal(coming(hidden, 'joined').length, 0);
  const gone: Stand = stand();
  gone.seat.removeFromParent();
  assert.equal(coming(gone, 'joined').length, 0);
});

drawnAs('pieces', 'a bystander in pieces who is skipped outside the picture is still skipped as one shape', (): void => {
  const own: Stand = stand();
  cullCrowdSkins(own.seat);
  assert.deepEqual(drawnFrom(own, 0), [true, true]);
  assert.deepEqual(drawnFrom(own, 10), [false, false]);
  turnTo(own, 'joined');
  assert.deepEqual(namesOf(own.seat.children), [JOINED_BODY.mark]);
  assert.deepEqual(drawnFrom(own, 0), [true]);
  assert.deepEqual(drawnFrom(own, 10), [false]);
});

drawnAs('joined', 'a bystander in one shape who is skipped outside the picture is still skipped in pieces', (): void => {
  const own: Stand = stand();
  cullCrowdSkins(own.seat);
  assert.deepEqual(drawnFrom(own, 10), [false]);
  turnTo(own, 'pieces');
  assert.deepEqual(namesOf(own.seat.children), ['skin', 'coat']);
  assert.deepEqual(drawnFrom(own, 0), [true, true]);
  assert.deepEqual(drawnFrom(own, 10), [false, false]);
});

drawnAs('pieces', 'a body nobody asked to skip is drawn from everywhere before and after a change', (): void => {
  const own: Stand = stand();
  assert.deepEqual(drawnFrom(own, 10), [true, true]);
  turnTo(own, 'joined');
  assert.deepEqual(drawnFrom(own, 10), [true]);
});
