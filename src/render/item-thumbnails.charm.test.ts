import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Box3 } from 'three';
import { BoxGeometry, Group, Mesh, MeshBasicMaterial } from 'three';
import { hanging, THUMBNAIL } from './item-thumbnails.ts';

const CORD = { wide: 0.2, bottom: 0.07, top: 0.186 } as const;

function charm(parts: readonly { readonly wide: number; readonly bottom: number; readonly top: number }[]): Group {
  const worn: Group = new Group();
  for (const part of parts) {
    const shape: BoxGeometry = new BoxGeometry(part.wide, part.top - part.bottom, 0.01, 1, 8, 1);
    shape.translate(0, (part.top + part.bottom) / 2, 0);
    worn.add(new Mesh(shape, new MeshBasicMaterial()));
  }
  return worn;
}

void test('a big pendant is whole in its picture, even where it reaches halfway up its cord', (): void => {
  const framed: Box3 = hanging(charm([CORD, { wide: 0.09, bottom: 0.006, top: 0.091 }, { wide: 0.096, bottom: 0, top: 0.084 }]));
  assert.ok(0.091 > 0.186 * THUMBNAIL.charmShare);
  assert.ok(Math.abs(framed.max.y - 0.091) < 1e-6);
  assert.ok(Math.abs(framed.min.y) < 1e-6);
  assert.ok(Math.abs(framed.max.x - 0.048) < 1e-6);
});

void test('a charm made of one part still shows its lowest share', (): void => {
  const framed: Box3 = hanging(charm([{ wide: 0.2, bottom: 0, top: 0.2 }]));
  assert.ok(framed.max.y <= 0.2 * THUMBNAIL.charmShare + 1e-6);
});
