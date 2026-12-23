import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { AroundScatter, Content, ZoneDef, ZoneProp, ZoneScatter } from '../../sim/content/types.ts';
import { must } from '../../test/support.ts';
import type { ScatterStone } from './zone-scatter.ts';
import { scatterStones } from './zone-scatter.ts';

const content: Content = loadContent();
const cave: ZoneDef = must(content.zones.get('under_hall'), 'the first cave');

function isRound(rule: ZoneScatter): rule is AroundScatter {
  return rule.type === 'around';
}

void test('no water is laid round a fire of the first cave, which dries the ground it burns on', () => {
  const wet: readonly AroundScatter[] = cave.scatter.filter(isRound).filter((rule: AroundScatter): boolean => rule.props.some((prop: string): boolean => prop.includes('puddle')));
  assert.ok(wet.length > 0);
  assert.deepEqual(wet.flatMap((rule: AroundScatter): string[] => rule.anchors.filter((anchor: string): boolean => anchor === 'cave_fire' || anchor === 'cave_embers')), []);
});

void test('loose ground cover strewn over the caves keeps off the bare rock round a fire', () => {
  for (const id of ['under_hall', 'under_hall_2', 'under_hall_3']) {
    const zone: ZoneDef = must(content.zones.get(id), id);
    const rules: readonly ZoneScatter[] = zone.scatter.filter((rule: ZoneScatter): boolean => rule.type === 'open' && rule.avoids !== undefined);
    const fires: readonly ZoneProp[] = zone.props.filter((placed: ZoneProp): boolean => placed.prop === 'cave_fire' || placed.prop === 'cave_embers');
    const stones: readonly ScatterStone[] = scatterStones(content, { ...zone, scatter: rules });
    assert.ok(rules.length > 0 && stones.length > 0, id);
    assert.deepEqual(stones.filter((stone: ScatterStone): boolean => fires.some((fire: ZoneProp): boolean => Math.hypot(fire.x - stone.x, fire.z - stone.z) < 3.4)), [], id);
  }
});
