import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, SkillTreeNodeDef } from '../../sim/content/types.ts';
import { chartRoute } from '../hud/chart-model.ts';
import { stepsFrom } from '../hud/chart-steps.ts';
import { placeNames, placeSpans } from './named-places.ts';
import type { PlaceNames, PlacePicks, PlaceSpan, Span } from './named-places.ts';

const content: Content = loadContent();
const shown = (_path: string, name: string): string => name;
const NAMES: PlaceNames = placeNames(content, shown);
const FAR: readonly string[] = ['storm_blade_far', 'blade_wind_far', 'wind_stone_far', 'stone_echo_far', 'echo_storm_far'];
const ADVICE: string = 'Spend them on Slack Water, Second Breath, Far Crossing and Meeting of Winds: about 8% more damage.';

function linked(text: string, allocated: readonly string[] = [], picks: PlacePicks | null = null, names: PlaceNames = NAMES, taken: readonly Span[] = []): readonly (readonly [string, string])[] {
  return placeSpans(text, names, { allocated }, picks, taken).map((span: PlaceSpan): readonly [string, string] => [text.slice(span.start, span.end), span.place]);
}

function points(...places: readonly string[]): PlacePicks {
  return { points: places, idle: [] };
}

function renamed(names: Readonly<Record<string, string>>): Content {
  return { ...content, skillTree: content.skillTree.map((node: SkillTreeNodeDef): SkillTreeNodeDef => ({ ...node, name: names[node.id] ?? node.name })) };
}

function farSource(path: string, name: string): string {
  return path === 'skillTree/storm_blade_far/name' ? 'Far Crossing' : name;
}

function say(translated: string, text: string, picks: PlacePicks | null = null): readonly (readonly [string, string])[] {
  return linked(text, [], picks, placeNames(renamed({ storm_blade_far: translated }), farSource));
}

void test('each of the five places called Far Crossing is linked when it is the one his advice holds', (): void => {
  for (const far of FAR) {
    const found = linked(ADVICE, ['storm_storm_bolt'], points('spring_tide_slack_water', 'wind_8', far, 'stone_echo_mid'));
    assert.deepEqual(found, [['Slack Water', 'spring_tide_slack_water'], ['Second Breath', 'wind_8'], ['Far Crossing', far], ['Meeting of Winds', 'stone_echo_mid']]);
  }
});

void test('without his advice the closest place of the name by path is linked, and places named before it count as held', (): void => {
  for (const held of [['storm_storm_bolt'], ['heavy_hands'], ['storm_storm_bolt', 'stormcallers_focus', 'storm_2']]) {
    const [first] = linked('Take Far Crossing.', held);
    const steps: ReadonlyMap<string, number> = stepsFrom(content, held);
    assert.equal(steps.get(first?.[1] ?? ''), Math.min(...FAR.map((id: string): number => steps.get(id) ?? 99)));
  }
  for (const far of FAR) {
    const near: SkillTreeNodeDef | undefined = content.skillTree.find((node: SkillTreeNodeDef): boolean => /\s/.test(node.name) && node.common === null && chartRoute(content, [far], node.id).length === 1 && content.skillTree.filter((other: SkillTreeNodeDef): boolean => other.name === node.name).length === 1);
    if (near === undefined) continue;
    const found = linked(`Take ${near.name}, then Far Crossing.`, ['storm_storm_bolt']);
    if (found.length === 2) assert.equal(found[1]?.[1], far, near.name);
  }
});

void test('a place already taken is passed over for the next of its name, and is linked only when all are taken', (): void => {
  const [first] = linked('Far Crossing', ['storm_storm_bolt']);
  const [second] = linked('Far Crossing', ['storm_storm_bolt', first?.[1] ?? '']);
  assert.notEqual(second?.[1], first?.[1]);
  assert.deepEqual(linked('Far Crossing', FAR, points('storm_blade_far')).length, 1);
});

void test('two of one name in his advice are linked in his order, and a name said twice stays one place', (): void => {
  const two = linked('Far Crossing first, then the other Far Crossing.', [], points('echo_storm_far', 'wind_stone_far'));
  assert.deepEqual(two.map((entry: readonly [string, string]): string => entry[1]), ['echo_storm_far', 'wind_stone_far']);
  const one = linked('Far Crossing. Yes, Far Crossing.', ['storm_storm_bolt'], points('echo_storm_far'));
  assert.deepEqual(one.map((entry: readonly [string, string]): string => entry[1]), ['echo_storm_far', 'echo_storm_far']);
});

void test('a place he says to give back is the one that is held', (): void => {
  assert.deepEqual(linked('Take back Far Crossing.', ['wind_stone_far'], { points: [], idle: ['wind_stone_far'] }), [['Far Crossing', 'wind_stone_far']]);
});

void test('ordinary words that are also places stay words', (): void => {
  for (const text of ['Your current gear is fine.', 'It is out of reach.', 'Watch your footing, then wash off the salt.', 'Current gear is fine.', 'Well met. Reach the hall first.', 'The far crossing is cold.']) assert.deepEqual(linked(text), [], text);
  assert.deepEqual(linked('A long reach and a current of wind.', [], points('storm_1')), []);
});

void test('a word written as a name in the middle of a sentence is a place, and so is one his advice holds', (): void => {
  const word: SkillTreeNodeDef | undefined = content.skillTree.find((node: SkillTreeNodeDef): boolean => node.name === 'Current');
  assert.ok(word !== undefined);
  assert.equal(linked('Then take Current for the mana.').length, 1);
  assert.deepEqual(linked('Current comes next.', [], points(word.id)), [['Current', word.id]]);
});

void test('a name shared with a skill or an affix is a place only when his advice holds it', (): void => {
  const bolt: SkillTreeNodeDef | undefined = content.skillTree.find((node: SkillTreeNodeDef): boolean => node.name === 'Storm Bolt');
  assert.ok(bolt !== undefined);
  assert.deepEqual(linked('Your Storm Bolt hits hard, and Fleet boots help.'), []);
  assert.deepEqual(linked('Take Storm Bolt.', [], points(bolt.id)), [['Storm Bolt', bolt.id]]);
});

void test('names are found in the translation and in English, in every script', (): void => {
  const far: PlacePicks = points('storm_blade_far');
  assert.deepEqual(say('Дальнее перекрестье', 'Возьми Дальнее перекрестье.'), [['Дальнее перекрестье', 'storm_blade_far']]);
  assert.deepEqual(say('遠い交差', 'まず遠い交差を取れ。'), [['遠い交差', 'storm_blade_far']]);
  assert.deepEqual(say('远交汇', '先点远交汇。'), [['远交汇', 'storm_blade_far']]);
  assert.deepEqual(say('먼 교차로', '먼 교차로를 찍어라.'), [['먼 교차로', 'storm_blade_far']]);
  assert.deepEqual(say('İğ', 'Önce İğ, sonra yol.', far), [['İğ', 'storm_blade_far']]);
  assert.deepEqual(say('İğ', 'Take Far Crossing.', far), [['Far Crossing', 'storm_blade_far']]);
  assert.deepEqual(say('Fernweg', 'Nimm den Fernweg.'), []);
  assert.deepEqual(say('Fernweg', 'Nimm den Fernweg.', far), [['Fernweg', 'storm_blade_far']]);
});

void test('a name inside an item name or inside another word is not a place, and apostrophes match in both forms', (): void => {
  assert.deepEqual(linked(ADVICE, [], null, NAMES, [{ start: 14, end: 25 }]).map((entry: readonly [string, string]): string => entry[0]), ['Second Breath', 'Far Crossing', 'Meeting of Winds']);
  assert.deepEqual(linked('Far Crossings'), []);
  const node: SkillTreeNodeDef | undefined = content.skillTree.find((entry: SkillTreeNodeDef): boolean => /\w'\w* \w/.test(entry.name));
  assert.ok(node !== undefined);
  const curly: string = node.name.replaceAll("'", '\u2019');
  assert.deepEqual(linked(`Take ${curly}.`, [], points(node.id)), [[curly, node.id]]);
});
