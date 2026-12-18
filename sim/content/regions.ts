import type { RawContent } from './parse.ts';
import { ContentError, fields, isFields, items, text } from './read.ts';
import type { Fields } from './read.ts';
import type { Content } from './types.ts';

const PREFIX: string = 'expedition_';

export function missingRegion(content: Content, save: Fields): boolean {
  const absent = (id: unknown): boolean => typeof id === 'string' && id.startsWith(PREFIX) && !content.zones.has(id);
  const visited: unknown = save['visited'];
  const quests: unknown = save['quests'];
  return absent(save['zone']) || (Array.isArray(visited) && visited.some(absent))
    || (isFields(quests) && Object.keys(quests).some((id: string): boolean => id.startsWith(PREFIX) && !content.quests.has(id)));
}

export function withRegions(base: RawContent, value: unknown): RawContent {
  const regions: readonly unknown[] = items(value, 'regions');
  if (regions.length === 0) return base;
  const world: Fields = fields(base.world, 'world');
  let acts: readonly unknown[] = items(world['acts'], 'world.acts');
  const zones: unknown[] = [...base.zones];
  const monsters: unknown[] = [...items(base.monsters, 'monsters')];
  const quests: unknown[] = [...items(base.quests, 'quests')];
  for (const [index, entry] of regions.entries()) {
    const where: string = `regions[${index}]`;
    const region: Fields = fields(entry, where);
    const host: string = text(region, 'host', where);
    const at: number = base.zones.findIndex((zone: unknown): boolean => isFields(zone) && zone['id'] === host);
    if (at < 0) throw new ContentError(where, `unknown host ${host}`);
    const parent: Fields = fields(zones[at], host);
    const zone: Fields = fields(region['zone'], where);
    const id: string = text(zone, 'id', where);
    const quest: Fields = fields(region['quest'], where);
    const exit: Fields = fields(region['exit'], where);
    if (!id.startsWith(PREFIX) || quest['id'] !== id || exit['to'] !== id) throw new ContentError(where, 'expected matching expedition_ zone, quest and exit destination');
    const exits: readonly unknown[] = items(parent['exits'], host);
    if (exits.some((door: unknown): boolean => isFields(door) && door['id'] === exit['id'])) throw new ContentError(where, 'duplicate host exit');
    zones[at] = { ...parent, exits: [...exits, exit], props: [...items(parent['props'], host), ...items(region['props'], where)] };
    const place: Fields = fields(region['place'], where);
    acts = acts.map((entryValue: unknown): Fields => {
      const act: Fields = fields(entryValue, 'act');
      const atlas: Fields = fields(act['atlas'], 'atlas');
      const places: readonly unknown[] = items(atlas['places'], 'atlas.places');
      const anchor: unknown = places.find((spot: unknown): boolean => isFields(spot) && spot['zone'] === host);
      if (!isFields(anchor)) return act;
      const spot: Fields = { zone: id, x: place['x'], y: place['y'], chain: anchor['chain'], when: [{ type: 'visited', zone: host }] };
      const road: Fields = { from: host, to: id, via: [] };
      return { ...act, atlas: { ...atlas, places: [...places, spot], roads: [...items(atlas['roads'], 'atlas.roads'), road] } };
    });
    for (const enemy of items(region['monsters'] ?? [], where)) {
      const monster: Fields = fields(enemy, where);
      if (!text(monster, 'id', where).startsWith(id + '_')) throw new ContentError(where, 'expected a regional monster ID');
      monsters.push(monster);
    }
    zones.push(zone);
    quests.push(quest);
  }
  return { ...base, zones, quests, monsters, world: { ...world, acts } };
}

export function regionSources(value: unknown): ReadonlyMap<string, string> {
  const sources: Map<string, string> = new Map<string, string>();
  for (const entry of items(value, 'regions')) {
    const region: Fields = fields(entry, 'region');
    const zone: Fields = fields(region['zone'], 'region.zone');
    sources.set(text(zone, 'id', 'region.zone'), text(region, 'host', 'region'));
  }
  return sources;
}
