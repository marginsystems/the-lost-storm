import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, SkillTreeNodeDef } from '../../sim/content/types.ts';
import type { NameView } from './chart-label.ts';
import { markSpecialtyNames, masteryLine, placeHome, specialtyLine } from './tree-specialty.ts';
import type { SpecialtyName } from './tree-specialty.ts';

const content: Content = loadContent();
const limited: Content = { ...content, chart: { ...content.chart, specialtyLimit: 3 } };

function placeOf(id: string): SkillTreeNodeDef {
  const found: SkillTreeNodeDef | undefined = content.skillTree.find((node: SkillTreeNodeDef): boolean => node.id === id);
  if (found === undefined) throw new Error(`no place ${id}`);
  return found;
}

function recordingName(id: string, marks: Map<string, boolean>): SpecialtyName {
  const view: NameView = {
    at: { x: 0, y: 0 },
    halfWidth: 0,
    halfHeight: 0,
    pins: false,
    measure: (): void => undefined,
    place: (): void => undefined,
    mark: (state: string, on: boolean): void => void marks.set(`${id}.${state}`, on),
  };
  return { id, view };
}

void test('a card names a common place as Common, a specialty place by its specialty and an arm place by its arm', (): void => {
  assert.equal(placeHome(content, placeOf('common_blade_wind_1')), content.chart.common.name);
  assert.equal(placeHome(content, placeOf('maelstrom_1')), 'The Maelstrom');
  assert.equal(placeHome(content, placeOf('blade_gate')), 'The Turning Tide');
});

void test('only a specialty place names its arm, and says how many can be followed only when the chart limits them', (): void => {
  assert.equal(specialtyLine(content, placeOf('maelstrom_1')), 'A specialty of The Turning Tide.');
  assert.equal(specialtyLine(limited, placeOf('maelstrom_1')), 'A specialty of The Turning Tide. Up to three specialties can be followed across the whole tree.');
  assert.equal(specialtyLine(content, placeOf('blade_gate')), null);
  assert.equal(specialtyLine(content, placeOf('common_blade_wind_1')), null);
});

void test('followed specialties are marked chosen; the rest close only once three are followed', (): void => {
  const marks: Map<string, boolean> = new Map<string, boolean>();
  const names: readonly SpecialtyName[] = [recordingName('maelstrom', marks), recordingName('spring_tide', marks), recordingName('kiln', marks)];
  markSpecialtyNames(limited, names, ['maelstrom_1']);
  assert.deepEqual(Object.fromEntries(marks), { 'maelstrom.closed': false, 'maelstrom.chosen': true, 'spring_tide.closed': false, 'spring_tide.chosen': false, 'kiln.closed': false, 'kiln.chosen': false });
  markSpecialtyNames(limited, names, ['maelstrom_1', 'spring_tide_1', 'tidal_bore_1']);
  assert.deepEqual(Object.fromEntries(marks), { 'maelstrom.closed': false, 'maelstrom.chosen': true, 'spring_tide.closed': false, 'spring_tide.chosen': true, 'kiln.closed': true, 'kiln.chosen': false });
  markSpecialtyNames(limited, names, []);
  assert.equal(marks.get('kiln.closed'), false);
  assert.equal(marks.get('maelstrom.chosen'), false);
});

void test('with every specialty open no specialty name ever closes', (): void => {
  const marks: Map<string, boolean> = new Map<string, boolean>();
  markSpecialtyNames(content, [recordingName('kiln', marks)], ['maelstrom_1', 'spring_tide_1', 'tidal_bore_1']);
  assert.equal(marks.get('kiln.closed'), false);
});

void test('a capstone card counts the places held in its specialty, and no other place has the line', (): void => {
  assert.equal(masteryLine(content, placeOf('kiln_firebreak'), ['kiln_1', 'kiln_2', 'hearth_1']), 'Capstone of The Kiln: 2 of its 76 places held.');
  assert.equal(masteryLine(content, placeOf('kiln_1'), ['kiln_1']), null);
});
