import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { AroundScatter, Content, ZoneDef, ZoneScatter } from '../../sim/content/types.ts';
import { must } from '../../test/support.ts';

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
