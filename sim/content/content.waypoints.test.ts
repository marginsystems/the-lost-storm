import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from './content.ts';
import type { ActDef, Content } from './types.ts';
import type { ZoneDef } from './zone-types.ts';

const content: Content = loadContent();

const SPACING = {
  exitsFromWaypoint: 1,
} as const;

function neighbours(zones: ReadonlyMap<string, ZoneDef>): ReadonlyMap<string, ReadonlySet<string>> {
  const links: Map<string, Set<string>> = new Map<string, Set<string>>();
  const link = (from: string, to: string): void => {
    const set: Set<string> = links.get(from) ?? new Set<string>();
    set.add(to);
    links.set(from, set);
  };
  for (const zone of zones.values()) {
    for (const exit of zone.exits) {
      link(zone.id, exit.to);
      link(exit.to, zone.id);
    }
  }
  return links;
}

function exitsToWaypoint(zones: ReadonlyMap<string, ZoneDef>, links: ReadonlyMap<string, ReadonlySet<string>>, start: string): number | null {
  const seen: Set<string> = new Set<string>([start]);
  let front: string[] = [start];
  for (let steps: number = 0; front.length > 0; steps += 1) {
    if (front.some((id: string): boolean => (zones.get(id)?.waypoint ?? null) !== null)) return steps;
    const next: string[] = [];
    for (const id of front) {
      for (const near of links.get(id) ?? []) {
        if (seen.has(near) || !zones.has(near)) continue;
        seen.add(near);
        next.push(near);
      }
    }
    front = next;
  }
  return null;
}

function strandedIn(act: ActDef, zones: ReadonlyMap<string, ZoneDef>, links: ReadonlyMap<string, ReadonlySet<string>>): string[] {
  return act.atlas.places.flatMap((place): string[] => {
    const steps: number | null = exitsToWaypoint(zones, links, place.zone);
    return steps === null || steps > SPACING.exitsFromWaypoint ? [`${act.id}: ${place.zone} is ${steps === null ? 'never' : String(steps)} exits from a waypoint`] : [];
  });
}

void test('no zone on any act map lies more than one exit from a waypoint, so a hero who leaves is never far from the way back', (): void => {
  const links: ReadonlyMap<string, ReadonlySet<string>> = neighbours(content.zones);
  const stranded: string[] = content.world.acts.flatMap((act: ActDef): string[] => strandedIn(act, content.zones, links));
  assert.deepEqual(stranded, []);
});

void test('the spacing check catches an act whose run of lairs has no waypoint for two exits', (): void => {
  const street: ZoneDef | undefined = content.zones.get('bleeding_street');
  assert.notEqual(street, undefined);
  if (street === undefined) return;
  const zones: Map<string, ZoneDef> = new Map<string, ZoneDef>(content.zones);
  zones.set(street.id, { ...street, waypoint: null });
  const act: ActDef | undefined = content.world.acts.find((candidate: ActDef): boolean => candidate.atlas.places.some((place): boolean => place.zone === street.id));
  assert.notEqual(act, undefined);
  if (act === undefined) return;
  assert.ok(strandedIn(act, zones, neighbours(zones)).some((line: string): boolean => line.includes('wicks_harbour is 2 exits')));
});
