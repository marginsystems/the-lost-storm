import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BoxGeometry, Group, Mesh, MeshBasicMaterial, Vector3 } from 'three';
import { must } from '../../test/support.ts';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, WearableDef, WearRegion } from '../../sim/content/types.ts';
import { framing, THUMBNAIL, trunk } from './item-thumbnails.ts';

const content: Content = loadContent();

function wide(times: number): Group {
  const posed: Group = new Group();
  posed.add(new Mesh(new BoxGeometry(times, 1, 0.2), new MeshBasicMaterial()));
  return posed;
}

function widthOf(region: WearRegion, posed: Group): number {
  const def: WearableDef = must([...content.wearables.values()].find((entry: WearableDef): boolean => entry.region === region), region);
  return framing({ def, frame: 'man', model: '', pieces: [], drawn: [], iconWith: [] })(posed).getSize(new Vector3()).x;
}

void test('a crop top and the belt below it are framed whole, and a top with its arms out is framed on the trunk', (): void => {
  const crop: number = THUMBNAIL.trunkFrom - 0.1;
  const spread: number = THUMBNAIL.trunkFrom + 0.1;
  assert.ok(Math.abs(trunk(wide(crop)).getSize(new Vector3()).x - crop) < 1e-6);
  assert.ok(Math.abs(trunk(wide(spread)).getSize(new Vector3()).x - THUMBNAIL.trunkWide) < 1e-6);
});

void test('legs and boots are framed whole however wide they are, so shorts are never cut to one side', (): void => {
  const short: number = THUMBNAIL.wideFrom * 2;
  for (const region of ['legs', 'feet'] as const) assert.ok(Math.abs(widthOf(region, wide(short)) - short) < 1e-6, region);
});
