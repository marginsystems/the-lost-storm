import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BufferGeometry, Color, Matrix4, MeshStandardMaterial, Texture, Vector4 } from 'three';
import type { ArmourTrim } from './armour-finish.ts';
import type { CornerLook, CornerPiece } from './corner-paint.ts';
import { partKey } from './joined-body.ts';

const MAIL: ArmourTrim = { panel: new Vector4(0, 1, 0, 0.69), craft: new Vector4(0, 0, 0.52, 0.28), edging: new Color('#bbcad5'), stone: new Color('#000000'), royal: false, fine: false, plain: '0.0' };
const WORN: CornerLook = { trim: MAIL, skin: false, eye: false, worn: true };
const HAUBERK: CornerPiece = { geometry: new BufferGeometry(), material: new MeshStandardMaterial({ color: '#8a8378', roughness: 0.7 }), look: WORN, ranges: null, placed: null };

function keyOf(change: Partial<CornerPiece> = {}): string {
  return partKey({ piece: { ...HAUBERK, ...change } });
}

function trimmed(change: Partial<ArmourTrim>): Partial<CornerPiece> {
  return { look: { ...WORN, trim: { ...MAIL, ...change } } };
}

function painted(change: ConstructorParameters<typeof MeshStandardMaterial>[0]): Partial<CornerPiece> {
  return { material: new MeshStandardMaterial({ color: '#8a8378', roughness: 0.7, ...change }) };
}

void test('a body that is hidden whole never takes the shape of one that is shown whole', (): void => {
  assert.notEqual(keyOf({ ranges: [] }), keyOf({ ranges: null }));
});

void test('pieces that differ in anything painted into the shape get a shape each', (): void => {
  const changes: readonly Partial<CornerPiece>[] = [
    {},
    { geometry: new BufferGeometry() },
    { ranges: [{ start: 0, count: 300 }] },
    { ranges: [{ start: 0, count: 150 }] },
    { ranges: [{ start: 0, count: 150 }, { start: 150, count: 150 }] },
    { placed: new Matrix4().makeTranslation(0, 1, 0) },
    painted({ color: '#8a8379' }),
    painted({ roughness: 0.6 }),
    painted({ metalness: 0.3 }),
    painted({ map: new Texture() }),
    { look: { ...WORN, trim: null } },
    { look: { ...WORN, worn: false } },
    { look: { ...WORN, skin: true } },
    { look: { ...WORN, eye: true } },
    trimmed({ edging: new Color('#e4d0ad') }),
    trimmed({ plain: 'plainPanel' }),
    trimmed({ craft: new Vector4(0, 0, 0.52, 0) }),
    trimmed({ panel: new Vector4(0, 1, 0, 0.58) }),
  ];
  assert.equal(new Set<string>(changes.map(keyOf)).size, changes.length);
});

void test('the same piece in a material of its own shares the shape', (): void => {
  assert.equal(keyOf({ material: HAUBERK.material.clone(), look: { ...WORN, trim: { ...MAIL, craft: MAIL.craft.clone() } } }), keyOf());
});
