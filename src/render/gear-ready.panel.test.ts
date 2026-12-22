import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BoxGeometry, BufferAttribute, Mesh, MeshStandardMaterial } from 'three';
import type { BufferGeometry, MeshStandardMaterialParameters } from 'three';
import type { WearableDef } from '../../sim/content/wear-types.ts';
import type { ArmourFinish } from './armour-finish.ts';
import { gearLooks, type WornModel } from './gear-ready.ts';

const PLATE: ArmourFinish = { material: 'plate', family: undefined };

function looks(name: string, settings: MeshStandardMaterialParameters = {}, options: { readonly region?: WearableDef['region']; readonly finish?: ArmourFinish; readonly marked?: boolean } = {}): string[] {
  const geometry: BufferGeometry = new BoxGeometry(1, 1, 1);
  if (options.marked === true) geometry.setAttribute('plainPanel', new BufferAttribute(new Float32Array(geometry.getAttribute('position').count), 1));
  const worn: WornModel = { def: { region: options.region ?? 'chest' }, finish: options.finish ?? PLATE, drawn: [new Mesh(geometry, new MeshStandardMaterial({ name, ...settings }))] };
  return gearLooks({ wearables: new Map<string, WornModel>([['man/piece', worn]]), attachments: new Map() }, 'man', { wearables: ['piece'], held: [] });
}

void test('a binding, a panel and a bare surface are three looks, because each draws its armour with another shader', (): void => {
  assert.equal(new Set<string>([...looks('plate'), ...looks('slit'), ...looks('lens')]).size, 3);
  assert.equal(new Set<string>([...looks('MI_Ranger', {}, { marked: true }), ...looks('oath_Peasant_Arms', {}, { marked: true })]).size, 2);
});

void test('two names that are drawn the same way stay one look', (): void => {
  assert.deepEqual(looks('plate'), looks('stone'));
  assert.deepEqual(looks('slit'), looks('lining'));
  assert.deepEqual(looks('plate', {}, { region: 'neck' }), looks('slit', {}, { region: 'neck' }));
});

void test('dull cloth and metal are two looks, because only metal keeps its roughness and metal pictures', (): void => {
  assert.notDeepEqual(looks('plate', { metalness: 0 }), looks('plate', { metalness: 1 }));
});
