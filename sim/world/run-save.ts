import type { RunCondition, RunFamily } from '../content/run-table-types.ts';
import { TEMPER_PILLARS } from '../content/run-table-types.ts';
import type { Content } from '../content/types.ts';
import { isFields } from '../content/read.ts';
import { PATH, forkCount } from './descent-path.ts';
import { LADDER, clampDepth, clashIn, emptyRun } from './run-state.ts';
import { readVows } from './vow-rules.ts';
import { clampTemper, earnedMarks, emptyTemper } from './run-temper.ts';
import { hoardHolds } from './run-hoard.ts';
import type { ForgeClear, Hoard, LongestRow, OwedSpoils, RunPin, RunSetup, RunState, Spoils, TemperRanks } from './run-types.ts';

const MAX_CLEARS: number = 1_000_000;
const MAX_GOLD: number = 1_000_000_000;
const MAX_OWED_ITEMS: number = 10_000;

function readPin(content: Content, value: unknown): RunPin | null {
  if (!isFields(value)) return null;
  const id: unknown = value['condition'];
  const pick: unknown = value['pick'];
  const known: RunCondition | undefined = content.runTable.conditions.find((entry: RunCondition): boolean => entry.id === id);
  if (known === undefined) return null;
  let read: RunPin | null = null;
  switch (known.pick) {
    case 'none':
      read = { condition: known.id, pick: null };
      break;
    case 'monster':
      read = typeof pick === 'string' && content.monsters.has(pick) ? { condition: known.id, pick } : null;
      break;
    case 'family':
      read = typeof pick === 'string' && content.runTable.families.some((family: RunFamily): boolean => family.id === pick) ? { condition: known.id, pick } : null;
      break;
  }
  return read;
}

function readSetup(content: Content, value: unknown, maxDepth: number): RunSetup | null {
  if (!isFields(value)) return null;
  const zone: unknown = value['zone'];
  const pins: unknown = value['pins'];
  if (typeof zone !== 'string' || !content.runTable.levels.includes(zone) || !Array.isArray(pins)) return null;
  const rawDepth: unknown = value['depth'];
  const depth: number = typeof rawDepth === 'number' ? Math.min(maxDepth, clampDepth(content.runTable.depths, rawDepth)) : 1;
  const list: readonly unknown[] = pins;
  const read: RunPin[] = [];
  for (const entry of list) {
    const pin: RunPin | null = readPin(content, entry);
    if (pin !== null && read.length < content.runTable.pins && !read.some((held: RunPin): boolean => held.condition === pin.condition) && clashIn(content, read, pin.condition) === null) read.push(pin);
  }
  const route = value['route'];
  if (isFields(route) && read.length === 0) {
    const seed = route['seed'];
    const choices: unknown = route['choices'];
    if (typeof seed === 'number' && Number.isInteger(seed) && seed > 0 && seed <= PATH.seedMax && Array.isArray(choices)) {
      const picked: boolean[] = [];
      for (const choice of choices as readonly unknown[]) {
        if (typeof choice !== 'boolean' || picked.length === forkCount(depth)) break;
        picked.push(choice);
      }
      return { zone, depth, pins: [], route: { layout: route['layout'] === 2 ? 2 : 1, seed, choices: picked } };
    }
  }
  return { zone, depth, pins: read };
}

function readWhole(value: unknown, least: number, most: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return least;
  return Math.max(least, Math.min(most, Math.floor(value)));
}

function readTemper(value: unknown): TemperRanks {
  const out: TemperRanks = emptyTemper();
  if (!isFields(value)) return out;
  for (const pillar of TEMPER_PILLARS) {
    const raw: unknown = value[pillar];
    out[pillar] = typeof raw === 'number' && Number.isFinite(raw) ? Math.max(0, Math.floor(raw)) : 0;
  }
  return out;
}

export const FORGE_HISTORY: number = 8;

function readForge(content: Content, raw: unknown, clears: number, best: number): ForgeClear[] {
  if (!Array.isArray(raw)) return [];
  const list: readonly unknown[] = raw;
  const result: ForgeClear[] = [];
  for (const entry of list.slice(-FORGE_HISTORY)) {
    if (!isFields(entry)) continue;
    const { number, zone, depth, standing, total } = entry;
    if (typeof zone !== 'string' || !content.runTable.levels.includes(zone)) continue;
    if (typeof number !== 'number' || !Number.isSafeInteger(number) || number <= (result.at(-1)?.number ?? 0) || number > clears) continue;
    if (typeof depth !== 'number' || !Number.isInteger(depth) || depth < 1 || depth > best) continue;
    if (typeof total !== 'number' || !Number.isInteger(total) || total < 0 || total > content.runTable.forge.attacks.length) continue;
    if (typeof standing !== 'number' || !Number.isInteger(standing) || standing < 0 || standing > total) continue;
    result.push({ number, zone, depth, standing, total });
  }
  return result;
}

function readSpoils(content: Content, value: unknown, most: number): Spoils | null {
  if (!isFields(value) || content.runTable.stair === undefined) return null;
  const { monster, rank, zone } = value;
  if (typeof monster !== 'string' || !content.monsters.has(monster) || typeof zone !== 'string' || !content.runTable.levels.includes(zone)) return null;
  if (typeof rank !== 'string' || !content.packRanks.ranks.some((entry): boolean => entry.id === rank && entry.leader !== null)) return null;
  const spoils: Spoils = { gold: readWhole(value['gold'], 0, MAX_GOLD), items: readWhole(value['items'], 0, most), level: readWhole(value['level'], 1, content.player.xp.maxLevel), monster, rank, zone };
  return spoils;
}

function readHoard(content: Content, value: unknown, clears: number): Hoard | null {
  const spoils: Spoils | null = readSpoils(content, value, content.runTable.stair?.mostItems ?? 0);
  if (spoils === null || !isFields(value) || clears === 0) return null;
  return { ...spoils, row: readWhole(value['row'], 1, clears) };
}

function readOwed(content: Content, value: unknown): OwedSpoils | null {
  const spoils: Spoils | null = readSpoils(content, value, MAX_OWED_ITEMS);
  return spoils === null || !hoardHolds(spoils) ? null : spoils;
}

function readLongest(content: Content, value: unknown, clears: number, best: number): LongestRow | null {
  if (!isFields(value) || content.runTable.stair === undefined || clears === 0 || best === 0) return null;
  return { row: readWhole(value['row'], 1, clears), depth: readWhole(value['depth'], 1, best) };
}

export function readRun(content: Content, value: unknown): RunState {
  if (!isFields(value)) return emptyRun();
  const bestDepth: number = readWhole(value['bestDepth'], 0, content.runTable.depths.max);
  const stored = value['unlocked'];
  const modern = typeof stored === 'number' && Number.isInteger(stored);
  const unlockedDepth = Math.min(content.runTable.depths.max, modern ? readWhole(stored, Math.max(1, bestDepth), bestDepth + LADDER.maxSkip) : bestDepth + 1);
  const clears = Math.max(modern ? 0 : bestDepth, readWhole(value['clears'], 0, MAX_CLEARS));
  const active = readSetup(content, value['active'], unlockedDepth);
  const elapsed = value['elapsed'];
  const forge: ForgeClear[] = readForge(content, value['forge'], clears, bestDepth);
  const vows: string[] = readVows(content, value['vows'], bestDepth);
  const broken: boolean = active === null && value['active'] !== null && value['active'] !== undefined;
  const hoard: Hoard | null = broken ? null : readHoard(content, value['hoard'], clears);
  const owed: OwedSpoils | null = readOwed(content, value['owed']);
  const longest: LongestRow | null = readLongest(content, value['longest'], clears, bestDepth);
  const budget: number = earnedMarks(content.runTable.temper, bestDepth, clears);
  const temper: TemperRanks = clampTemper(content.runTable.temper, readTemper(value['temper']), budget);
  return {
    active,
    ...(modern ? { unlocked: unlockedDepth } : {}),
    ...(active === null ? {} : { elapsed: typeof elapsed === 'number' && Number.isFinite(elapsed) ? Math.min(LADDER.limit, Math.max(0, elapsed)) : 0 }),
    last: readSetup(content, value['last'], unlockedDepth),
    ...(forge.length === 0 ? {} : { forge }),
    ...(vows.length === 0 ? {} : { vows }),
    ...(active !== null && value['stood'] === true ? { stood: true } : {}),
    ...(hoard === null ? {} : { hoard }),
    ...(owed === null ? {} : { owed }),
    ...(longest === null ? {} : { longest }),
    bestDepth,
    clears,
    temper,
  };
}
