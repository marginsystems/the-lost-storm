import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must } from '../../test/support.ts';
import { loadContent } from './content.ts';
import { markerDressing, zonePlaces } from './markers.ts';
import type { Place } from './markers.ts';
import type { PropDef, SurfaceDef } from './prop-types.ts';
import type { Content, ZoneDef, ZoneProp, ZoneScatter } from './types.ts';

const CONTENT: Content = loadContent();
const EARLY: readonly string[] = ['hall_of_time', 'hideout'];
const HEAVY: readonly string[] = ['textures/ashlar_', 'textures/cave_mud_', 'textures/mossy_wall_'];

function surfacesOf(zone: ZoneDef): ReadonlySet<string> {
  const props: readonly string[] = [...zone.props.map((placed: ZoneProp): string => placed.prop), ...zone.scatter.flatMap((rule: ZoneScatter): readonly string[] => rule.props)];
  const worn: readonly string[] = props.flatMap((id: string): string[] => {
    const def: PropDef | undefined = CONTENT.props.get(id);
    return def === undefined ? [] : Object.values(def.surfaces);
  });
  const marked: readonly string[] = zonePlaces(CONTENT, zone).flatMap((place: Place): string[] => Object.values(markerDressing(place.kind, zone)));
  return new Set<string>([...worn, ...marked, ...Object.values(zone.floors)]);
}

function texturesOf(zone: ZoneDef): string[] {
  return [...surfacesOf(zone)].flatMap((id: string): string[] => {
    const surface: SurfaceDef = must(CONTENT.surfaces.get(id), id);
    return [surface.color, surface.normal, surface.orm].filter((path: string | null): path is string => path !== null);
  });
}

void test('the first areas after the shore load no heavy texture that only one small thing would show', (): void => {
  for (const id of EARLY) {
    const textures: readonly string[] = texturesOf(must(CONTENT.zones.get(id), id));
    assert.ok(textures.length > 0, id);
    assert.deepEqual(textures.filter((path: string): boolean => HEAVY.some((heavy: string): boolean => path.startsWith(heavy))), [], id);
  }
});
