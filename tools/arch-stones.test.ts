import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../sim/content/content.ts';
import type { GlimpsePiece } from '../sim/content/story-types.ts';
import { WAKE_ARCH } from '../src/opening/wake-reveal.ts';
import { WAKE_GROUND_LOOK } from '../src/render/wake-ground-shader.ts';
import type { ArchStone } from './arch-stones.ts';
import { ARCH, archStones, ringStands } from './arch-stones.ts';
import { stoneMesh } from './cut-stone.ts';

type Reflection = Readonly<Record<'pillar' | 'half' | 'crown' | 'spring', number>>;

const OUTLINE: Readonly<Record<'wide' | 'deep' | 'tall' | 'slack', number>> = { wide: 3, deep: 0.25, tall: 6, slack: 0.02 };
const NEAR: number = 0.05;

function heights(stones: readonly ArchStone[], axis: number): number[] {
  return stones.flatMap((stone: ArchStone): number[] => stoneMesh(stone.planes).positions.filter((_: number, index: number): boolean => index % 3 === axis));
}

void test('the arch stays inside the outline the hero walks around', (): void => {
  const stones: readonly ArchStone[] = archStones();
  assert.ok(heights(stones, 0).every((x: number): boolean => Math.abs(x) < OUTLINE.wide + OUTLINE.slack));
  assert.ok(heights(stones, 2).every((z: number): boolean => Math.abs(z) < OUTLINE.deep + OUTLINE.slack));
  const tall: readonly number[] = heights(stones, 1);
  assert.ok(Math.min(...tall) > -OUTLINE.slack && Math.max(...tall) < OUTLINE.tall);
});

void test('the arch is broken on one side only, and stands the same every time it is built', (): void => {
  assert.ok(ringStands(ARCH.stones - 1) && ringStands(0) && !ringStands(ARCH.stub) && !ringStands(ARCH.broken - 1));
  assert.deepEqual(archStones(), archStones());
});

void test('the stones come in two shades, the lighter one more often', (): void => {
  const stones: readonly ArchStone[] = archStones();
  const dark: number = stones.filter((stone: ArchStone): boolean => stone.dress === 'Highlights').length;
  assert.ok(dark > stones.length / 6 && dark < stones.length / 2, `${dark} of ${stones.length}`);
});

void test('the reflection in the waking pool has the outline of the arch that stands over it', (): void => {
  const piece: GlimpsePiece | undefined = loadContent().zones.get('between')?.void?.glimpses[0]?.pieces[0];
  assert.ok(piece !== undefined);
  const scale: number = piece.scale * WAKE_ARCH.scale;
  const { pillar, half, crown, spring }: Reflection = WAKE_GROUND_LOOK.arch;
  assert.ok(Math.abs(spring - ARCH.spring * scale) < NEAR);
  assert.ok(Math.abs(pillar - half - ARCH.inner * scale) < NEAR);
  assert.ok(Math.abs(pillar + crown - ARCH.outer * scale) < NEAR);
});
