import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { BufferGeometry, Texture } from 'three';
import { Bone, BufferAttribute, Group, MeshStandardMaterial, PlaneGeometry, Skeleton, SkinnedMesh, Texture as Picture } from 'three';
import { drained } from '../../sim/work.ts';
import { must } from '../../test/support.ts';
import type { CornerPiece } from './corner-paint.ts';
import { emptyCorners } from './corner-paint.ts';
import type { CornerPicture, PictureReader } from './corner-picture.ts';
import { pictureFrom } from './corner-picture.ts';
import type { JoinedBody, JoinPart } from './joined-body.ts';
import { bodiesFor, createJoinedBody, drawBodies, JOINED_BODY, joinWaiting } from './joined-body.ts';
import type { CasterCache } from './shadow-caster.ts';
import { createCasterCache } from './shadow-caster.ts';

const MOST_STEPS: number = 400;
const GREY: CornerPicture = pictureFrom({ side: 1, bytes: [128, 128, 128, 255] }, false, false);

interface Shelf extends PictureReader {
  here: boolean;
}

function shelf(here: boolean = true): Shelf {
  const own: Shelf = { here, holds: (): boolean => false, ready: (): boolean => own.here, read: (_texture: Texture): CornerPicture | null => (own.here ? GREY : null) };
  return own;
}

function part(name: string, seat: Group, bones: Skeleton, map: Texture | null = null): JoinPart {
  const geometry: BufferGeometry = new PlaneGeometry(1, 1, 60, 60);
  const count: number = must(geometry.attributes['position'], 'position').count;
  geometry.setAttribute('skinIndex', new BufferAttribute(new Uint16Array(count * 4), 4)).setAttribute('skinWeight', new BufferAttribute(new Float32Array(count * 4).fill(0.25), 4));
  const material: MeshStandardMaterial = new MeshStandardMaterial({ map });
  const mesh: SkinnedMesh = new SkinnedMesh(geometry, material);
  mesh.name = name;
  mesh.bind(bones);
  seat.add(mesh);
  const piece: CornerPiece = { geometry, material, look: { trim: null, skin: false, eye: false, worn: false }, ranges: null, placed: null };
  return { mesh, piece };
}

interface Stand {
  readonly seat: Group;
  readonly parts: JoinPart[];
  readonly body: JoinedBody;
  readonly made: SkinnedMesh[];
}

function stand(cache: CasterCache = createCasterCache(), pictures: PictureReader = shelf(), shared?: readonly JoinPart[], map: Texture | null = null): Stand {
  const seat: Group = new Group();
  const bones: Skeleton = new Skeleton([new Bone()]);
  const parts: JoinPart[] = ['skin', 'coat'].map((name: string, at: number): JoinPart => {
    const fresh: JoinPart = part(name, seat, bones, map);
    const known: JoinPart | undefined = shared?.[at];
    return known === undefined ? fresh : { mesh: fresh.mesh, piece: known.piece };
  });
  const made: SkinnedMesh[] = [];
  const shape = (): SkinnedMesh => {
    const mesh: SkinnedMesh = new SkinnedMesh(emptyCorners(), new MeshStandardMaterial());
    mesh.name = JOINED_BODY.mark;
    mesh.visible = false;
    made.push(mesh);
    return mesh;
  };
  return { seat, parts, body: createJoinedBody({ shape, seat, cache, pictures, parts: (): readonly JoinPart[] => parts }), made };
}

function shown({ seat }: Stand): string[] {
  return seat.children.filter((child): boolean => child.visible).map((child): string => child.name);
}

function stepsToJoin(own: Stand): number {
  for (let step: number = 1; step <= MOST_STEPS; step += 1) {
    own.body.step();
    if (shown(own).includes(JOINED_BODY.mark)) return step;
  }
  throw new Error('the body was never joined');
}

function joined(name: string, run: () => void): void {
  void test(name, (): void => {
    drawBodies('joined');
    try {
      run();
    } finally {
      drawBodies('pieces');
    }
  });
}

joined('a body is drawn in pieces until its one shape is ready, which takes several small steps', (): void => {
  const own: Stand = stand();
  own.body.join();
  assert.deepEqual(shown(own), ['skin', 'coat']);
  assert.ok(stepsToJoin(own) > 3);
  assert.deepEqual(shown(own), [JOINED_BODY.mark]);
  assert.equal(must(must(own.made[0], 'shape').geometry.index, 'index').count, 2 * 60 * 60 * 6);
});

joined('the hidden shape waits in the scene with the layout it will be drawn with, so its shader can be built ahead', (): void => {
  const own: Stand = stand();
  own.body.join();
  const waiting: SkinnedMesh = must(own.made[0], 'shape');
  assert.ok(waiting.parent === own.seat);
  assert.equal(waiting.visible, false);
  const before: readonly string[] = Object.keys(waiting.geometry.attributes);
  stepsToJoin(own);
  assert.deepEqual(Object.keys(waiting.geometry.attributes), before);
});

joined('a level that draws pieces never makes the shape, and a change of level swaps both ways', (): void => {
  drawBodies('pieces');
  const own: Stand = stand();
  own.body.join();
  own.body.step();
  assert.equal(own.made.length, 0);
  drawBodies('joined');
  stepsToJoin(own);
  drawBodies('pieces');
  own.body.step();
  assert.deepEqual(own.seat.children.map((child): string => child.name), ['skin', 'coat']);
  assert.equal(own.made.length, 1);
});

joined('a second body in the same clothes takes the shape that is there at once', (): void => {
  const cache: CasterCache = createCasterCache();
  const first: Stand = stand(cache);
  first.body.join();
  stepsToJoin(first);
  const second: Stand = stand(cache, shelf(), first.parts);
  second.body.join();
  assert.deepEqual(shown(second), [JOINED_BODY.mark]);
  assert.ok(must(second.made[0], 'second').geometry === must(first.made[0], 'first').geometry);
  assert.equal(cache.size, 1);
});

joined('a body whose pictures are still on their way stays in pieces and does not hold up the next', (): void => {
  const late: Shelf = shelf(false);
  const waiting: Stand = stand(createCasterCache(), late, undefined, new Picture());
  const next: Stand = stand();
  waiting.body.join();
  next.body.join();
  waiting.body.step();
  assert.ok(stepsToJoin(next) < 30);
  for (let step: number = 0; step < 30; step += 1) waiting.body.step();
  assert.deepEqual(shown(waiting), ['skin', 'coat']);
  late.here = true;
  stepsToJoin(waiting);
});

joined('two bodies are joined one after the other, and one that is no longer there gives up its turn', (): void => {
  const first: Stand = stand();
  const second: Stand = stand();
  first.body.join();
  second.body.join();
  first.body.step();
  for (let step: number = 0; step < 20; step += 1) second.body.step();
  assert.deepEqual(shown(second), ['skin', 'coat']);
  first.body.dispose();
  assert.ok(stepsToJoin(second) < 30);
  const gone: Stand = stand();
  const left: Stand = stand();
  gone.body.join();
  left.body.join();
  gone.body.step();
  assert.ok(stepsToJoin(left) <= JOINED_BODY.patience + 30);
});

joined('while a zone loads every waiting body is joined in small steps, and one without its pictures is left for later', (): void => {
  const late: Stand = stand(createCasterCache(), shelf(false), undefined, new Picture());
  const first: Stand = stand();
  const second: Stand = stand();
  const gone: Stand = stand();
  for (const own of [late, first, second, gone]) own.body.join();
  gone.body.dispose();
  const work: Generator<void, void> = joinWaiting();
  assert.equal(work.next().done, false);
  assert.deepEqual(shown(first), ['skin', 'coat']);
  drained(work);
  assert.deepEqual([late, first, second, gone].map((own: Stand): boolean => shown(own).includes(JOINED_BODY.mark)), [false, true, true, false]);
  first.body.step();
  second.body.step();
  assert.deepEqual(shown(first), [JOINED_BODY.mark]);
  assert.equal(joinWaiting().next().done, true);
  late.body.dispose();
});

joined('a change of clothes puts the pieces back and joins the new set', (): void => {
  const own: Stand = stand();
  own.body.join();
  stepsToJoin(own);
  const old: BufferGeometry = must(own.made[0], 'shape').geometry;
  own.body.apart();
  assert.deepEqual(own.seat.children.map((child): string => child.name), ['skin', 'coat']);
  own.parts.push(part('boots', own.seat, new Skeleton([new Bone()])));
  own.body.join();
  assert.deepEqual(shown(own), ['skin', 'coat', 'boots']);
  stepsToJoin(own);
  assert.deepEqual(shown(own), [JOINED_BODY.mark]);
  assert.ok(must(own.made[0], 'shape').geometry !== old);
});

joined('a picture with several samples a pixel keeps bodies in pieces, where a sliver of a triangle would overshoot its corner colours', (): void => {
  assert.deepEqual([bodiesFor('joined', 0), bodiesFor('joined', 2), bodiesFor('joined', 4), bodiesFor('pieces', 0)], ['joined', 'pieces', 'pieces', 'pieces']);
});

joined('each piece goes back to the group it came from', (): void => {
  const own: Stand = stand();
  const beside: Group = new Group();
  own.parts.push(part('head', beside, new Skeleton([new Bone()])));
  own.body.join();
  stepsToJoin(own);
  assert.equal(beside.children.length, 0);
  own.body.apart();
  assert.deepEqual(beside.children.map((child): string => child.name), ['head']);
  assert.deepEqual(own.seat.children.map((child): string => child.name), ['skin', 'coat']);
});

joined('a body thrown away as one shape leaves its own pieces behind, not a shape that may be freed under it', (): void => {
  const cache: CasterCache = createCasterCache(0);
  const own: Stand = stand(cache);
  own.body.join();
  stepsToJoin(own);
  const freed: string[] = [];
  must(own.made[0], 'shape').geometry.addEventListener('dispose', (): void => {
    freed.push(own.seat.children.map((child): string => child.name).join(' '));
  });
  own.body.dispose();
  assert.deepEqual(freed, ['skin coat']);
  assert.deepEqual(shown(own), ['skin', 'coat']);
  assert.equal(cache.size, 0);
});

joined('a single piece is left as it is', (): void => {
  const own: Stand = stand();
  own.parts.pop();
  own.body.join();
  for (let step: number = 0; step < 30; step += 1) own.body.step();
  assert.equal(own.made.length, 0);
  assert.deepEqual(shown(own), ['skin', 'coat']);
});
