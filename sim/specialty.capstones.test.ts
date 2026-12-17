import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from './content/content.ts';
import type { Content, SkillMod, SkillTreeNodeDef, SpecialtyDef } from './content/types.ts';
import { canAllocate, placeLinks } from './progression.ts';
import { armPlaces, specialtyPlaces } from './specialty.ts';
import { allocatedNodes, resolveSkill } from './stats.ts';

const content: Content = loadContent();
const SHORTEST_CAPSTONE_COUNT: number = 35;

function steps(start: string): Map<string, string | null> {
  const links: ReadonlyMap<string, readonly string[]> = placeLinks(content);
  const came: Map<string, string | null> = new Map<string, string | null>([[start, null]]);
  const queue: string[] = [start];
  for (let index: number = 0; index < queue.length; index += 1) {
    const at: string | undefined = queue[index];
    if (at === undefined) break;
    for (const next of links.get(at) ?? []) {
      if (came.has(next)) continue;
      came.set(next, at);
      queue.push(next);
    }
  }
  return came;
}

function routeOf(came: ReadonlyMap<string, string | null>, target: string): string[] {
  const route: string[] = [];
  let step: string | null = target;
  while (step !== null) {
    route.unshift(step);
    step = came.get(step) ?? null;
  }
  return route;
}

function startOf(path: string): string {
  const start: SkillTreeNodeDef | undefined = armPlaces(content, path).find((node: SkillTreeNodeDef): boolean => node.requires.length === 0);
  assert.ok(start !== undefined, path);
  return start.id;
}

function capstoneOf(specialty: SpecialtyDef): SkillTreeNodeDef {
  const found: readonly SkillTreeNodeDef[] = specialtyPlaces(content, specialty.id).filter((node: SkillTreeNodeDef): boolean => node.mastery !== null);
  assert.equal(found.length, 1, specialty.id);
  const [capstone] = found;
  assert.ok(capstone !== undefined);
  return capstone;
}

void test('every specialty ends in exactly one capstone keystone, on the place farthest from its arm\'s start', (): void => {
  for (const specialty of content.chart.specialties) {
    const capstone: SkillTreeNodeDef = capstoneOf(specialty);
    const came: ReadonlyMap<string, string | null> = steps(startOf(specialty.path));
    const far: number = Math.max(...specialtyPlaces(content, specialty.id).map((node: SkillTreeNodeDef): number => routeOf(came, node.id).length));
    assert.equal(capstone.kind, 'keystone', capstone.id);
    assert.equal(routeOf(came, capstone.id).length, far, capstone.id);
  }
});

void test('no place outside a specialty carries a mastery', (): void => {
  for (const node of content.skillTree) if (node.specialty === null) assert.equal(node.mastery, null, node.id);
});

void test('a capstone taken by the shortest way already counts most of its lane, and the route can be taken in that order', (): void => {
  for (const specialty of content.chart.specialties) {
    const capstone: SkillTreeNodeDef = capstoneOf(specialty);
    const route: readonly string[] = routeOf(steps(startOf(specialty.path)), capstone.id);
    route.forEach((id: string, index: number): void => assert.ok(canAllocate(content, route.slice(0, index), 1, id), `${specialty.id} ${id}`));
    const held: number = route.filter((id: string): boolean => specialtyPlaces(content, specialty.id).some((node: SkillTreeNodeDef): boolean => node.id === id)).length;
    assert.ok(held >= SHORTEST_CAPSTONE_COUNT, `${specialty.id}: ${held}`);
  }
});

void test('a held capstone grows its mastery with every place held in its specialty, through the same stats every skill reads', (): void => {
  const kiln: SpecialtyDef | undefined = content.chart.specialties.find((entry: SpecialtyDef): boolean => entry.id === 'kiln');
  assert.ok(kiln !== undefined);
  const capstone: SkillTreeNodeDef = capstoneOf(kiln);
  const route: readonly string[] = routeOf(steps(startOf('stone')), capstone.id);
  const lane: ReadonlySet<string> = new Set<string>(specialtyPlaces(content, 'kiln').map((node: SkillTreeNodeDef): string => node.id));
  const held: number = route.filter((id: string): boolean => lane.has(id)).length;
  const placed: SkillTreeNodeDef | undefined = allocatedNodes(content, route, '*').find((node: SkillTreeNodeDef): boolean => node.id === capstone.id);
  assert.ok(placed !== undefined);
  const fire: readonly SkillMod[] = placed.skillMods.filter((mod: SkillMod): boolean => mod.target.type === 'group' && mod.target.group === 'fire' && mod.field === 'damagePercent');
  assert.equal(fire.length, 1);
  assert.ok(Math.abs((fire[0]?.value ?? 0) - 0.006 * held) < 1e-9);
  const burst = content.skills.get('fire_burst');
  assert.ok(burst !== undefined);
  const without: readonly string[] = route.filter((id: string): boolean => id !== capstone.id);
  assert.ok(resolveSkill(content, burst, route).damage.weaponPercent > resolveSkill(content, burst, without).damage.weaponPercent);
});
