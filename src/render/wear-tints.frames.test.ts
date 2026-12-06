import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BoxGeometry, Color, MeshStandardMaterial, Skeleton, SkinnedMesh, Texture } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, WearableDef } from '../../sim/content/types.ts';
import { must } from '../../test/support.ts';
import { mergeSkinnedAlike } from './merge-alike.ts';
import { tintWearPieces } from './wear-tints.ts';

const TORSO_TINTS: readonly (readonly [string, string])[] = [['woman', 'f478ad'], ['man', 'c5c3b5']];

void test('the Woman Traveller tint replaces only the torso color within the shared cloth batch', (): void => {
  const content: Content = loadContent();
  const def: WearableDef = must(content.wearables.get('traveller_coat'), 'Traveller coat');
  const atlas: Texture = new Texture();
  const material: MeshStandardMaterial = new MeshStandardMaterial({ map: atlas });
  const geometry: BoxGeometry = new BoxGeometry();
  const torso: SkinnedMesh = new SkinnedMesh(geometry, material);
  const sleeve: SkinnedMesh = new SkinnedMesh(geometry, material);
  const skeleton: Skeleton = new Skeleton();
  torso.name = 'Traveller_Body';
  sleeve.name = 'Traveller_Arms';
  torso.bind(skeleton);
  sleeve.bind(skeleton);

  for (const [frame, torsoTint] of TORSO_TINTS) {
    const pieces: readonly SkinnedMesh[] = tintWearPieces([torso, sleeve], def.pieceTints, def.pieceTintsByFrame?.get(frame));
    const colors: readonly string[] = pieces.map((piece: SkinnedMesh): string => {
      const tint = piece.geometry.getAttribute('color');
      return new Color(tint.getX(0), tint.getY(0), tint.getZ(0)).getHexString();
    });
    assert.deepEqual(colors, [torsoTint, 'b4bdaf']);
    const merged: SkinnedMesh[] = mergeSkinnedAlike(pieces);
    assert.equal(merged.length, 1);
    const batch: SkinnedMesh = must(merged[0], 'cloth batch');
    assert.ok(batch.material instanceof MeshStandardMaterial && batch.material.map === atlas);
  }
  assert.ok(!geometry.hasAttribute('color'));
});
