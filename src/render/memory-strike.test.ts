import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { VfxLightning } from '../../sim/content/types.ts';
import type { MemoryStrikeDeps } from './memory-strike.ts';
import { MEMORY_STRIKE, strikeMemory } from './memory-strike.ts';

interface Drawn {
  readonly kind: 'sky' | 'roots' | 'char';
  readonly x: number;
  readonly z: number;
  readonly radius: number;
  readonly forks: number;
  readonly width: number;
}

function recorder(): { readonly deps: MemoryStrikeDeps; readonly drawn: Drawn[] } {
  const drawn: Drawn[] = [];
  const deps: MemoryStrikeDeps = {
    kit: {
      skyStrike: (x: number, z: number, _color: unknown, look: VfxLightning, radius: number): void => void drawn.push({ kind: 'sky', x, z, radius, forks: 1, width: look.width }),
      crawl: (x: number, z: number, _color: unknown, look: VfxLightning, radius: number, forks: number): void => void drawn.push({ kind: 'roots', x, z, radius, forks, width: look.width }),
    },
    char: (x: number, z: number, radius: number): void => void drawn.push({ kind: 'char', x, z, radius, forks: 0, width: 0 }),
  };
  return { deps, drawn };
}

void test('a memory is struck by one thick bolt from the sky with thinner roots that run out to its edge, over a burnt spot', (): void => {
  const { deps, drawn } = recorder();
  strikeMemory(deps, { x: 4, z: -3 }, 6, '#ff8a3c');
  assert.deepEqual(drawn.map(({ kind }: Drawn): string => kind), ['char', 'sky', 'roots']);
  assert.ok(drawn.every(({ x, z }: Drawn): boolean => x === 4 && z === -3));
  const [char, sky, roots] = drawn;
  assert.ok(char !== undefined && sky !== undefined && roots !== undefined);
  assert.ok(char.radius < 6 && roots.radius >= 6);
  assert.ok(sky.width > roots.width);
  assert.equal(roots.forks, MEMORY_STRIKE.roots);
});
