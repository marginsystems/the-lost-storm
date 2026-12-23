import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Matrix4, Vector3 } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { Content } from '../../sim/content/types.ts';
import { lanternGlows, lanternPoint, windowGlows } from './lobby-glows.ts';
import type { Mound } from './lobby-ground.ts';
import { pieceMatrix } from './lobby-scenery.ts';
import { LOBBY_SETS, setMounds } from './lobby-sets.ts';
import type { Glow, Lamp, LobbySet, SetPiece } from './lobby-sets.ts';

const content: Content = loadContent();

function gateSet(): LobbySet {
  const gate: LobbySet | undefined = LOBBY_SETS.sets.get('gate');
  assert.ok(gate !== undefined);
  return gate;
}

function placedIn(set: LobbySet): (piece: SetPiece) => Matrix4 {
  const mounds: readonly Mound[] = setMounds(set);
  return (piece: SetPiece): Matrix4 => pieceMatrix(piece, 1, mounds, 0);
}

function lanterns(set: LobbySet): readonly Vector3[] {
  return set.pieces.flatMap((piece: SetPiece): Vector3[] => {
    const at: Vector3 | null = lanternPoint(piece, content.props, placedIn(set));
    return at === null ? [] : [at];
  });
}

void test('every lit lantern of the gate road carries one glow, out on its arm and up at its glass', (): void => {
  const gate: LobbySet = gateSet();
  const glows: readonly Glow[] = lanternGlows(gate, content.props, placedIn(gate));
  const lit: readonly SetPiece[] = gate.pieces.filter((piece: SetPiece): boolean => piece.prop === 'gate_lantern_lit');
  assert.equal(glows.length, lit.length);
  assert.ok(lit.length > 0);
  glows.forEach((glow: Glow, index: number): void => {
    const piece: SetPiece | undefined = lit[index];
    assert.ok(piece !== undefined);
    const arm: number = Math.hypot(glow.x - piece.x, glow.z - piece.z);
    assert.ok(Math.abs(arm - 1.365 * piece.size) < 0.01, `${arm}`);
    assert.ok(glow.y > 2.3 && glow.y < 3.5, `${glow.y}`);
  });
});

void test('the real light of a lantern shines from its glass, not from its post', (): void => {
  const gate: LobbySet = gateSet();
  const glass: readonly Vector3[] = lanterns(gate);
  const fromLanterns: readonly Lamp[] = gate.lamps.filter((lamp: Lamp): boolean => lamp.y > 2);
  assert.ok(fromLanterns.length > 0);
  for (const lamp of fromLanterns) assert.ok(Math.min(...glass.map((at: Vector3): number => Math.hypot(at.x - lamp.x, at.y - lamp.y, at.z - lamp.z))) < 0.05, `${lamp.x}, ${lamp.z}`);
});

void test('a set without lanterns gets no glow of its own', (): void => {
  for (const set of LOBBY_SETS.sets.values()) if (set.lantern === null) assert.equal(lanternGlows(set, content.props, placedIn(set)).length, 0, set.id);
});

void test('a far window is a narrow lit slit in a faint halo, never a round ball of light', (): void => {
  const lit: readonly Glow[] = [...LOBBY_SETS.sets.values()].flatMap((set: LobbySet): readonly Glow[] => windowGlows(set.skylines));
  assert.ok(lit.length > 0);
  for (const glow of lit) assert.ok(glow.tall >= 2 ? glow.size < 0.2 : glow.strength < 0.15, `${glow.size} ${glow.strength}`);
});
