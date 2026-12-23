import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PerspectiveCamera, Vector3 } from 'three';
import type { Matrix4 } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { Content } from '../../sim/content/types.ts';
import { lanternGlows } from './lobby-glows.ts';
import type { Mound } from './lobby-ground.ts';
import { LOBBY_ORBIT } from './lobby-orbit.ts';
import { pieceMatrix } from './lobby-scenery.ts';
import { LOBBY_SETS, setMounds } from './lobby-sets.ts';
import type { Glow, LobbySet, SetPiece } from './lobby-sets.ts';
import { LOBBY_STAGE, lobbyFraming } from './lobby-stage.ts';
import type { Framing } from './lobby-stage.ts';

const content: Content = loadContent();
interface Screen {
  readonly width: number;
  readonly tall: number;
}

const SCREEN: Screen = { width: 1720, tall: 968 };
const PHONE: Screen = { width: 390, tall: 844 };
const PANORAMA: Screen = { width: 2560, tall: 1080 };
const STONE_HALF: number = 0.45;
const BANNER_TOP: number = 3.53;
const HALF_WIDTH: ReadonlyMap<string, number> = new Map<string, number>([
  ['castle_pier', 0.76],
  ['castle_wall_a', 2],
  ['castle_wall_ruin', 2],
  ['great_doors', 3.81],
]);
const REAR: number = -15;
interface Course {
  readonly from: number;
  readonly to: number;
  readonly top: number;
  readonly deep: number;
}
const CROWN: ReadonlyMap<string, readonly Course[]> = new Map<string, readonly Course[]>([
  ['castle_pier', [{ from: -0.7, to: 0.7, top: 3.9, deep: 0.7 }]],
  ['castle_wall_a', [{ from: -2, to: 2, top: 3.4, deep: 0.3 }]],
  [
    'castle_wall_ruin',
    [
      { from: -2, to: -1.25, top: 3.3, deep: 0.3 },
      { from: -1.25, to: -0.7, top: 2.8, deep: 0.3 },
      { from: -0.7, to: -0.2, top: 2.1, deep: 0.3 },
      { from: -0.2, to: 0.7, top: 1.3, deep: 0.3 },
      { from: 0.7, to: 1.2, top: 1.8, deep: 0.3 },
      { from: 1.2, to: 2, top: 2.8, deep: 0.3 },
    ],
  ],
]);
const LIST: { readonly right: number; readonly top: number; readonly step: number } = { right: 0.195, top: 0.24, step: 0.005 };
const SHOULDER: number = 0.28;
const DOOR_LEAVES: { readonly half: number; readonly top: number; readonly deep: number; readonly wallTop: number } = { half: 2.56, top: 6.13, deep: 0.91, wallTop: 3.578 };

function gateSet(): LobbySet {
  const gate: LobbySet | undefined = LOBBY_SETS.sets.get('gate');
  assert.ok(gate !== undefined);
  return gate;
}

function placedIn(set: LobbySet): (piece: SetPiece) => Matrix4 {
  const mounds: readonly Mound[] = setMounds(set);
  return (piece: SetPiece): Matrix4 => pieceMatrix(piece, 1, mounds, 0);
}

function frontCamera(yaw: number, { width, tall }: Screen = SCREEN): PerspectiveCamera {
  const { distance, lookHeight } = LOBBY_ORBIT.far;
  const camera: PerspectiveCamera = new PerspectiveCamera(LOBBY_STAGE.fov, width / tall, LOBBY_STAGE.near, LOBBY_STAGE.far);
  camera.position.set(Math.sin(yaw) * distance, LOBBY_ORBIT.height, Math.cos(yaw) * distance);
  camera.lookAt(0, lookHeight, 0);
  const framing: Framing = lobbyFraming(width, tall);
  camera.zoom = framing.zoom;
  camera.setViewOffset(width, tall, (0.5 - framing.across) * width, framing.down * tall, width, tall);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
  return camera;
}

const TURNS: readonly number[] = [-1, -0.5, 0, 0.5, 1].map((share: number): number => share * LOBBY_ORBIT.swayRadians);

void test('while the camera sways no lantern slides behind the hero and lights up his face', (): void => {
  const gate: LobbySet = gateSet();
  const glows: readonly Glow[] = lanternGlows(gate, content.props, placedIn(gate));
  const { distance } = LOBBY_ORBIT.far;
  for (const yaw of TURNS) {
    for (const glow of glows) {
      const behind: number = -(glow.x * Math.sin(yaw) + glow.z * Math.cos(yaw));
      if (behind <= 0) continue;
      const nearer: number = distance / (distance + behind);
      const beside: number = Math.abs(glow.x * Math.cos(yaw) - glow.z * Math.sin(yaw)) * nearer;
      assert.ok(beside - (glow.size / 2) * nearer > SHOULDER, `the lantern at ${glow.x.toFixed(1)}, ${glow.z.toFixed(1)} comes within ${beside.toFixed(2)} m at ${yaw.toFixed(2)}`);
    }
  }
});

void test('the gate and the walls beside it overlap from every point of the sway, so no sky shines through between them', (): void => {
  const gate: LobbySet = gateSet();
  const place: (piece: SetPiece) => Matrix4 = placedIn(gate);
  const front: readonly SetPiece[] = gate.pieces.filter((piece: SetPiece): boolean => HALF_WIDTH.has(piece.prop) && piece.z < REAR);
  assert.ok(front.length >= 5);
  for (const yaw of TURNS) {
    const camera: PerspectiveCamera = frontCamera(yaw);
    const spans: readonly (readonly [number, number])[] = front
      .map((piece: SetPiece): readonly [number, number] => {
        const half: number = HALF_WIDTH.get(piece.prop) ?? 0;
        const left: number = new Vector3(-half, 1, 0).applyMatrix4(place(piece)).project(camera).x;
        const right: number = new Vector3(half, 1, 0).applyMatrix4(place(piece)).project(camera).x;
        return [Math.min(left, right), Math.max(left, right)];
      })
      .toSorted((one: readonly [number, number], other: readonly [number, number]): number => one[0] - other[0]);
    spans.slice(1).forEach((span: readonly [number, number], index: number): void => {
      const reached: number = Math.max(...spans.slice(0, index + 1).map((before: readonly [number, number]): number => before[1]));
      assert.ok(span[0] < reached, `a gap in the wall after piece ${index} at ${yaw.toFixed(2)}`);
    });
  }
});

interface Shade {
  readonly left: number;
  readonly right: number;
  readonly top: number;
}

function shadesOf(set: LobbySet, camera: PerspectiveCamera): readonly Shade[] {
  const place: (piece: SetPiece) => Matrix4 = placedIn(set);
  return set.pieces
    .filter((piece: SetPiece): boolean => piece.z < REAR)
    .flatMap((piece: SetPiece): Shade[] =>
      (CROWN.get(piece.prop) ?? []).map((course: Course): Shade => {
        const corners: readonly Vector3[] = [course.from, course.to].flatMap((x: number): Vector3[] => [-course.deep, course.deep].map((z: number): Vector3 => new Vector3(x, course.top, z).applyMatrix4(place(piece)).project(camera)));
        const across: readonly number[] = corners.map((corner: Vector3): number => (corner.x + 1) / 2);
        return { left: Math.min(...across), right: Math.max(...across), top: Math.max(...corners.map((corner: Vector3): number => (1 - corner.y) / 2)) };
      }),
    );
}

void test('torn stone closes the whole ground behind the list of characters, from every point of the sway', (): void => {
  const gate: LobbySet = gateSet();
  for (const yaw of TURNS) {
    const shades: readonly Shade[] = shadesOf(gate, frontCamera(yaw));
    for (let across: number = 0; across <= LIST.right; across += LIST.step) {
      const top: number = Math.min(...shades.filter((shade: Shade): boolean => shade.left <= across && shade.right >= across).map((shade: Shade): number => shade.top));
      assert.ok(top < LIST.top, `the sky shows ${top.toFixed(2)} down at ${across.toFixed(3)} across, turned ${yaw.toFixed(2)}`);
    }
  }
});

void test('the courtyard wall runs on past both edges of the frame, so no bare sky stands beside it behind the panels', (): void => {
  const gate: LobbySet = gateSet();
  const place: (piece: SetPiece) => Matrix4 = placedIn(gate);
  const walls: readonly SetPiece[] = gate.pieces.filter((piece: SetPiece): boolean => HALF_WIDTH.has(piece.prop) && piece.z < REAR);
  for (const screen of [SCREEN, PHONE, PANORAMA]) {
    for (const yaw of TURNS) {
      const camera: PerspectiveCamera = frontCamera(yaw, screen);
      const ends: readonly number[] = walls.flatMap((piece: SetPiece): readonly number[] => [-1, 1].map((side: number): number => new Vector3(side * (HALF_WIDTH.get(piece.prop) ?? 0), 1, 0).applyMatrix4(place(piece)).project(camera).x));
      assert.ok(Math.min(...ends) < -1 && Math.max(...ends) > 1, `the wall ends in view on ${screen.width}x${screen.tall} at ${yaw.toFixed(2)}`);
    }
  }
});

void test('the wall behind the hero breaks open between the list and the gate, so the storm shows through it', (): void => {
  const shades: readonly Shade[] = shadesOf(gateSet(), frontCamera(0));
  const open: readonly number[] = Array.from({ length: 50 }, (_: unknown, step: number): number => 0.2 + step * 0.006).filter((across: number): boolean => Math.min(1, ...shades.filter((shade: Shade): boolean => shade.left <= across && shade.right >= across).map((shade: Shade): number => shade.top)) > 0.32);
  assert.ok(open.length * 0.006 > 0.04 && open.length * 0.006 < 0.2, `${open.length}`);
});

void test('dark stone stands behind the great doors, so no bright sky shows through the gaps between their planks', (): void => {
  const gate: LobbySet = gateSet();
  const doors: SetPiece | undefined = gate.pieces.find((piece: SetPiece): boolean => piece.prop === 'great_doors');
  assert.ok(doors !== undefined);
  const leaf: number = DOOR_LEAVES.half * doors.size;
  const backing: SetPiece | undefined = gate.pieces.find((piece: SetPiece): boolean => piece.prop === 'castle_wall_a' && piece.z < doors.z - DOOR_LEAVES.deep * doors.size && Math.abs(piece.x - doors.x) < 0.1);
  assert.ok(backing !== undefined);
  assert.ok(2 * backing.size > leaf && DOOR_LEAVES.wallTop * backing.size - backing.sink > DOOR_LEAVES.top * doors.size - doors.sink);
});

void test('a banner behind the hero hangs whole inside the frame', (): void => {
  const gate: LobbySet = gateSet();
  const camera: PerspectiveCamera = frontCamera(0);
  const banners: readonly SetPiece[] = gate.pieces.filter((piece: SetPiece): boolean => piece.prop.startsWith('banner_') && piece.pitchDegrees === 0 && piece.z < 0);
  assert.ok(banners.length > 0);
  for (const piece of banners) {
    const top: Vector3 = new Vector3(0, BANNER_TOP, 0.56).applyMatrix4(placedIn(gate)(piece)).project(camera);
    assert.ok(top.y < 0.9, `${piece.prop} at ${piece.x} tops out at ${top.y.toFixed(2)}`);
  }
});

void test('no loose stone lies on the road in view, where it reads as a black hole, on a wide screen or on a phone', (): void => {
  const loose: readonly SetPiece[] = gateSet().pieces.filter((piece: SetPiece): boolean => piece.prop === 'path_stone');
  assert.ok(loose.length > 0);
  for (const screen of [SCREEN, PHONE]) {
    for (const yaw of TURNS) {
      const camera: PerspectiveCamera = frontCamera(yaw, screen);
      for (const piece of loose) {
        const seen: readonly Vector3[] = [-STONE_HALF, STONE_HALF].map((aside: number): Vector3 => new Vector3(piece.x + aside, 0, piece.z).project(camera));
        assert.ok(seen.every((at: Vector3): boolean => at.x > 1 || at.x < -1 || at.y < -1), `the stone at ${piece.x}, ${piece.z} is in view at ${yaw.toFixed(2)}`);
      }
    }
  }
});
