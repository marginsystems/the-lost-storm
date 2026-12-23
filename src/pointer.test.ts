import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { PointerKind, PointerSurface } from './pointer.ts';
import { createPointer, POINTER } from './pointer.ts';

void test('the pointer over the world is written only when what lies under it changes', (): void => {
  const written: string[] = [];
  const surface: PointerSurface = {
    style: {
      get cursor(): string {
        return written.at(-1) ?? '';
      },
      set cursor(value: string) {
        written.push(value);
      },
    },
  };
  const show: (kind: PointerKind) => void = createPointer(surface);
  for (const kind of ['calm', 'calm', 'attack', 'attack', 'act', 'calm'] as const) show(kind);
  assert.deepEqual(written, [POINTER.calm, POINTER.attack, POINTER.act, POINTER.calm]);
});
