import { RIG_FINISHES, SKILL_FINISHES } from '../../sim/content/encounter-looks.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Color, Group, Mesh, MeshStandardMaterial, ShaderMaterial } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import { must } from '../../test/support.ts';
import { disposeObject } from './effect-shapes.ts';
import { quarterHand } from './quarter-hand.ts';
import { createTelegraphs } from './telegraphs.ts';
import { ZONE_LIGHT, ZONE_LIGHT_BAKES } from './zone-light-bake.ts';

void test('encounter looks reference existing rigs and skills and use hands only for projectile deliveries', (): void => {
  const content = loadContent();
  for (const id of RIG_FINISHES.keys()) assert.ok(content.rigs.has(id), id);
  for (const [id, look] of SKILL_FINISHES) {
    const skill = must(content.skills.get(id), id);
    if (look.clockHand) assert.equal(skill.delivery.type, 'projectile');
  }
  assert.equal(RIG_FINISHES.get('reeve')?.zoneLight, true);
  assert.equal(RIG_FINISHES.get('standing_clock')?.fixedYaw, Math.PI / 6);
  assert.equal(SKILL_FINISHES.get('ledger_hands')?.clockHand, true);
});

void test('Reeve outlines each volley lane and the full Book Closes radius without moving the hit edges', (): void => {
  const content = loadContent();
  for (const id of ['ledger_hands', 'ledger_book_closes']) {
    const skill = must(content.skills.get(id), id);
    const delivery = skill.delivery;
    assert.ok(delivery.type === 'projectile' || delivery.type === 'nova');
    const parent: Group = new Group();
    const tells = createTelegraphs(parent);
    tells.start(1, 'actor', { x: 19, z: 15 }, { x: 0, z: 1 }, skill, skill.windup, new Color(0xcc5450), 0);
    const lights = must(parent.children[0], 'warning').children;
    assert.equal(lights.length, delivery.type === 'projectile' ? delivery.count : 1);
    for (const light of lights) {
      assert.ok(light instanceof Mesh && light.material instanceof ShaderMaterial);
      assert.equal(light.material.uniforms['uRadius']?.value, delivery.radius);
      assert.ok(light.material.uniforms['uBand']?.value > 0);
      assert.ok(light.material.uniforms['uWobble']?.value < delivery.radius);
    }
    tells.clear();
  }
});

void test('the Inner Hall supplies directional lighting to every moving part of Quarter Hands', (): void => {
  assert.equal(ZONE_LIGHT_BAKES.zones['ledger_court']?.directions, true);
  const hand: Mesh = quarterHand(new Color(0xd8b46a));
  for (const piece of [hand, ...hand.children]) {
    assert.ok(piece instanceof Mesh && piece.material instanceof MeshStandardMaterial);
    assert.ok(piece.material.customProgramCacheKey().includes(ZONE_LIGHT.programKey));
  }
  disposeObject(hand);
});
