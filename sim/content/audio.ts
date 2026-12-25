import regions from '../../data/regions.json' with { type: 'json' };
import { regionSources } from './regions.ts';
import audio from '../../data/audio.json' with { type: 'json' };
import type { TailwindTier } from './tailwind-types.ts';
import type { NoticeReason } from '../world/types.ts';
import type { Fields } from './read.ts';
import { choiceList, ContentError, each, fields, isFields, numeric, text } from './read.ts';
import type { ZoneEncounter } from './story-types.ts';
import type { Content, RarityDef, WeaponKind, ZoneDef } from './types.ts';
import { BODY_MATERIALS, WEAPON_KINDS } from './types.ts';

export const UI_ACTIONS = ['click', 'panel_open', 'panel_close', 'error', 'skill_point', 'equip', 'title_gone', 'gate_turn', 'gate_bar', 'gate_strain', 'gate_part', 'gate_shut'] as const;
export type UiAction = (typeof UI_ACTIONS)[number];

export const WORLD_SOUND_EVENTS = ['hero_step', 'hero_burn', 'hero_venom', 'level_up', 'surge', 'surge_cleared', 'monster_spawn', 'player_respawn', 'flask_used', 'quest_started', 'quest_advanced', 'quest_completed', 'waypoint_unlocked', 'moment_calm', 'moment_hostile', 'moment_strike', 'moment_strike_soft', 'monster_stunned', 'boss_phase', 'boss_defeated', 'stair_opened', 'hoard_won', 'hoard_lost', 'wake_stir', 'wake_front', 'wake_standing', 'portal_channel', 'portal_opened', 'portal_entered', 'portal_arrived', 'portal_closed', 'portal_hum', 'item_identified', 'empowered', 'tailwind_faded'] as const;
export type WorldSoundEvent = (typeof WORLD_SOUND_EVENTS)[number];

export const LIFE_SOUND_EVENTS = ['bats_disturbed', 'bat_flyby', 'lid_opened', 'lid_closed', 'crusher_grind', 'crusher_break', 'crusher_spill', 'forge_lift', 'forge_drop', 'forge_hit', 'rim_bell', 'rim_gears', 'rim_canvas', 'mill_pump', 'mill_creak', 'mill_lap', 'mill_rush', 'gate_thorn_start', 'gate_sun_start', 'gate_lock_start', 'gate_sift_start', 'gate_parish_start'] as const;
export type LifeSoundEvent = (typeof LIFE_SOUND_EVENTS)[number];

const NOTICE_KEYS: Readonly<Record<NoticeReason, true>> = { wrong_weapon: true, wall_full: true, no_mana: true, on_cooldown: true, inventory_full: true, flask_empty: true, life_full: true, mana_full: true, no_gold: true, stash_full: true, legendary_limit: true, portal_town: true, portal_boss: true, run_refused: true, run_level: true, unidentified: true, duel_gear: true };
const NOTICE_REASONS: readonly string[] = Object.keys(NOTICE_KEYS);

export const PLAYER_KEY: string = 'player';
export const GOLD_KEY: string = 'gold';
export const FALLBACK_KEY: string = 'fallback';

export const GUARD_OUTCOMES = ['blocked', 'broken'] as const;

const SOUND_ID: RegExp = /^[a-z][a-z0-9_]*$/;

const LIMITS = {
  volumeMax: 2,
  minHz: 20,
  maxHz: 20000,
  voicesMax: 16,
  cooldownMax: 60,
  delayMax: 600,
  reachMin: 5,
  reachMax: 200,
  holdMax: 30,
  pitchMin: 0.5,
  pitchMax: 2,
  jitterMax: 0.5,
  startOffsetMax: 0.25,
  repeatWithinMax: 30,
  brightenMax: 0.5,
  scoreMin: 10,
  scoreMax: 900,
} as const;

export interface CueDefaults {
  readonly volume: number;
  readonly maxVoices: number;
  readonly cooldown: number;
  readonly reach: number;
}

export interface PitchRange {
  readonly min: number;
  readonly max: number;
}

export interface RepeatSoften {
  readonly within: number;
  readonly gain: number;
  readonly floor: number;
}

export interface TakeFilter {
  readonly sound: string;
  readonly lowpassHz: number;
  readonly gain: number;
}

export interface CueDef {
  readonly filters?: readonly TakeFilter[];
  readonly alternates?: readonly string[];
  readonly sound: string;
  readonly volume: number;
  readonly maxVoices: number;
  readonly cooldown: number;
  readonly reach: number;
  readonly holdForVoice: number;
  readonly pitch: PitchRange | null;
  readonly volumeJitter: number | null;
  readonly startOffset: number;
  readonly repeat: RepeatSoften | null;
}

export interface WeaponCue extends CueDef {
  readonly weapons: readonly WeaponKind[];
  readonly brighten: number;
  readonly swell: number;
}

export type CueTable = ReadonlyMap<string, readonly WeaponCue[]>;

export interface AmbienceLoop {
  readonly sound: string;
  readonly volume: number;
}

export interface StingerNear {
  readonly surfaces: readonly string[];
  readonly reach: number;
}

export interface AmbienceStinger {
  readonly sound: string;
  readonly volume: number;
  readonly minDelay: number;
  readonly maxDelay: number;
  readonly pitch: PitchRange | null;
  readonly near: StingerNear | null;
}

export interface ScoreNote {
  readonly sound: string;
  readonly at: number;
  readonly volume: number;
  readonly rate: number;
  readonly pan: number;
}

export interface Score {
  readonly length: number;
  readonly notes: readonly ScoreNote[];
}

export interface ZoneAmbience {
  readonly loops: readonly AmbienceLoop[];
  readonly stingers: readonly AmbienceStinger[];
  readonly score: Score | null;
}

export interface AudioDef {
  readonly defaults: CueDefaults;
  readonly skillStart: CueTable;
  readonly skillImpact: CueTable;
  readonly projectileSpawn: CueTable;
  readonly projectileExpire: CueTable;
  readonly skillHit: CueTable;
  readonly areaStart: CueTable;
  readonly areaPulse: CueTable;
  readonly areaStrike: CueTable;
  readonly areaEnd: CueTable;
  readonly brand: CueTable;
  readonly silent: ReadonlyMap<string, string>;
  readonly hit: CueTable;
  readonly critHit: CueTable;
  readonly guarded: CueTable;
  readonly death: CueTable;
  readonly aggro: CueTable;
  readonly drop: CueTable;
  readonly pickup: CueTable;
  readonly notice: CueTable;
  readonly world: CueTable;
  readonly encounterNearing: CueTable;
  readonly encounterShown: CueTable;
  readonly life: CueTable;
  readonly ui: CueTable;
  readonly steps: CueTable;
  readonly tailwindKill: CueTable;
  readonly tailwindRise: CueTable;
  readonly ambience: ReadonlyMap<string, ZoneAmbience>;
  readonly lobby: ZoneAmbience;
}

export interface KnownIds {
  readonly skills: ReadonlySet<string>;
  readonly projectileSkills: ReadonlySet<string>;
  readonly areaSkills: ReadonlySet<string>;
  readonly endingSkills: ReadonlySet<string>;
  readonly monsters: ReadonlySet<string>;
  readonly rarities: ReadonlySet<string>;
  readonly zones: ReadonlySet<string>;
  readonly encounters: ReadonlySet<string>;
  readonly surfaces: ReadonlySet<string>;
  readonly tailwindTiers: ReadonlySet<string>;
}

function soundId(source: Fields, key: string, where: string): string {
  const id: string = text(source, key, where);
  if (!SOUND_ID.test(id)) throw new ContentError(`${where}.${key}`, `${id} is not a lower snake case sound id`);
  return id;
}

function ranged(source: Fields, key: string, fallback: number, min: number, max: number, where: string): number {
  if (source[key] === undefined) return fallback;
  const value: number = numeric(source, key, where);
  if (value < min || value > max) throw new ContentError(`${where}.${key}`, `expected ${min} to ${max}`);
  return value;
}

function required(source: Fields, key: string, min: number, max: number, where: string): number {
  const value: number = numeric(source, key, where);
  if (value < min || value > max) throw new ContentError(`${where}.${key}`, `expected ${min} to ${max}`);
  return value;
}

function pitchRange(source: Fields, where: string): PitchRange | null {
  const given: unknown = source['pitch'];
  if (given === undefined) return null;
  const pair: readonly unknown[] = Array.isArray(given) ? given.map((item: unknown): unknown => item) : [];
  const min: unknown = pair[0];
  const max: unknown = pair[1];
  if (typeof min !== 'number' || typeof max !== 'number' || pair.length !== 2) throw new ContentError(`${where}.pitch`, 'expected [lowest, highest] playback rates');
  if (!(min >= LIMITS.pitchMin && max <= LIMITS.pitchMax && min <= max)) throw new ContentError(`${where}.pitch`, `expected ${LIMITS.pitchMin} to ${LIMITS.pitchMax}, lowest first`);
  return { min, max };
}

function repeatSoften(source: Fields, where: string): RepeatSoften | null {
  const given: unknown = source['repeat'];
  if (given === undefined) return null;
  const rule: Fields = fields(given, `${where}.repeat`);
  const gain: number = required(rule, 'gain', 0.05, 1, `${where}.repeat`);
  const floor: number = required(rule, 'floor', 0.05, 1, `${where}.repeat`);
  return { within: required(rule, 'within', 0.05, LIMITS.repeatWithinMax, `${where}.repeat`), gain, floor };
}

function weaponCue(value: unknown, defaults: CueDefaults, where: string): WeaponCue {
  const source: Fields = fields(value, where);
  const weapons: readonly WeaponKind[] = source['weapons'] === undefined ? [] : choiceList(source, 'weapons', WEAPON_KINDS, where);
  return { ...cueFields(source, defaults, where), weapons, brighten: ranged(source, 'brighten', 0, 0, LIMITS.brightenMax, where), swell: ranged(source, 'swell', 0, 0, 1, where) };
}

function takeFilters(source: Fields, sounds: readonly string[], where: string): readonly TakeFilter[] {
  if (source['filters'] === undefined) return [];
  const seen = new Set<string>();
  return each(source['filters'], where + '.filters', (value: unknown, at: string): TakeFilter => {
    const rule = fields(value, at);
    const sound = soundId(rule, 'sound', at);
    if (!sounds.includes(sound) || seen.has(sound)) throw new ContentError(at, 'expected a unique sound from this cue');
    seen.add(sound);
    return {
      sound,
      lowpassHz: required(rule, 'lowpassHz', LIMITS.minHz, LIMITS.maxHz, at),
      gain: ranged(rule, 'gain', 1, 0.01, 1, at),
    };
  });
}

function cueFields(source: Fields, defaults: CueDefaults, where: string): CueDef {
  const maxVoices: number = ranged(source, 'maxVoices', defaults.maxVoices, 1, LIMITS.voicesMax, where);
  if (!Number.isInteger(maxVoices)) throw new ContentError(`${where}.maxVoices`, 'expected a whole number');
  const sound = soundId(source, 'sound', where);
  const alternates = source['alternates'] === undefined ? [] : each(source['alternates'], where + '.alternates', (value: unknown, at: string): string => soundId({ sound: value }, 'sound', at));
  if (new Set([sound, ...alternates]).size !== alternates.length + 1) throw new ContentError(where, 'duplicate sound variant');
  const filters = takeFilters(source, [sound, ...alternates], where);
  return {
    sound,
    ...(filters.length === 0 ? {} : { filters }),
    ...(alternates.length === 0 ? {} : { alternates }),
    volume: ranged(source, 'volume', defaults.volume, 0.01, LIMITS.volumeMax, where),
    maxVoices,
    cooldown: ranged(source, 'cooldown', defaults.cooldown, 0, LIMITS.cooldownMax, where),
    reach: ranged(source, 'reach', defaults.reach, LIMITS.reachMin, LIMITS.reachMax, where),
    holdForVoice: ranged(source, 'holdForVoice', 0, 0, LIMITS.holdMax, where),
    pitch: pitchRange(source, where),
    volumeJitter: source['volumeJitter'] === undefined ? null : required(source, 'volumeJitter', 0, LIMITS.jitterMax, where),
    startOffset: ranged(source, 'startOffset', 0, 0, LIMITS.startOffsetMax, where),
    repeat: repeatSoften(source, where),
  };
}

function table(source: Fields, key: string, allowed: ReadonlySet<string>, defaults: CueDefaults, where: string): CueTable {
  const entries: unknown = source[key];
  if (!isFields(entries)) throw new ContentError(`${where}.${key}`, 'expected an object');
  const result: Map<string, readonly WeaponCue[]> = new Map<string, readonly WeaponCue[]>();
  for (const [id, list] of Object.entries(entries)) {
    if (!allowed.has(id)) throw new ContentError(`${where}.${key}.${id}`, `unknown id, expected one of ${[...allowed].join(', ')}`);
    result.set(
      id,
      each(list, `${where}.${key}.${id}`, (entry: unknown, entryWhere: string): WeaponCue => weaponCue(entry, defaults, entryWhere)),
    );
  }
  return result;
}

function defaultsOf(value: unknown, where: string): CueDefaults {
  const source: Fields = fields(value, where);
  const maxVoices: number = numeric(source, 'maxVoices', where);
  if (!Number.isInteger(maxVoices) || maxVoices < 1 || maxVoices > LIMITS.voicesMax) throw new ContentError(`${where}.maxVoices`, `expected a whole number from 1 to ${LIMITS.voicesMax}`);
  const volume: number = numeric(source, 'volume', where);
  const cooldown: number = numeric(source, 'cooldown', where);
  if (volume <= 0 || volume > LIMITS.volumeMax) throw new ContentError(`${where}.volume`, `expected more than 0 and at most ${LIMITS.volumeMax}`);
  if (cooldown < 0 || cooldown > LIMITS.cooldownMax) throw new ContentError(`${where}.cooldown`, `expected 0 to ${LIMITS.cooldownMax}`);
  const reach: number = required(source, 'reach', LIMITS.reachMin, LIMITS.reachMax, where);
  return { volume, maxVoices, cooldown, reach };
}

function withExtras(ids: ReadonlySet<string>, ...extras: readonly string[]): ReadonlySet<string> {
  return new Set<string>([...ids, ...extras]);
}

function silentSkills(value: unknown, skills: ReadonlySet<string>, where: string): ReadonlyMap<string, string> {
  const entries: Fields = fields(value, where);
  const result: Map<string, string> = new Map<string, string>();
  for (const id of Object.keys(entries)) {
    if (!skills.has(id)) throw new ContentError(`${where}.${id}`, 'unknown skill');
    result.set(id, text(entries, id, where));
  }
  return result;
}

function stingerNear(source: Fields, surfaces: ReadonlySet<string>, where: string): StingerNear | null {
  if (source['near'] === undefined) return null;
  const near: Fields = fields(source['near'], `${where}.near`);
  const listed: readonly string[] = each(near['surfaces'], `${where}.near.surfaces`, (entry: unknown, entryWhere: string): string => {
    if (typeof entry !== 'string' || !surfaces.has(entry)) throw new ContentError(entryWhere, 'expected a surface id');
    return entry;
  });
  if (listed.length === 0) throw new ContentError(`${where}.near.surfaces`, 'expected at least one surface');
  return { surfaces: listed, reach: required(near, 'reach', LIMITS.reachMin, LIMITS.reachMax, `${where}.near`) };
}

function score(source: Fields, where: string): Score | null {
  if (source['score'] === undefined) return null;
  const given: Fields = fields(source['score'], `${where}.score`);
  const length: number = required(given, 'length', LIMITS.scoreMin, LIMITS.scoreMax, `${where}.score`);
  const notes: readonly ScoreNote[] = each(given['notes'], `${where}.score.notes`, (entry: unknown, entryWhere: string): ScoreNote => {
    const note: Fields = fields(entry, entryWhere);
    const at: number = required(note, 'at', 0, length, entryWhere);
    if (at >= length) throw new ContentError(`${entryWhere}.at`, `expected a time before the score's length of ${length}`);
    return {
      sound: soundId(note, 'sound', entryWhere),
      at,
      volume: ranged(note, 'volume', 1, 0.01, LIMITS.volumeMax, entryWhere),
      rate: ranged(note, 'rate', 1, LIMITS.pitchMin, LIMITS.pitchMax, entryWhere),
      pan: ranged(note, 'pan', 0, -1, 1, entryWhere),
    };
  });
  if (notes.length === 0) throw new ContentError(`${where}.score.notes`, 'expected at least one note');
  return { length, notes };
}

function zone(value: unknown, surfaces: ReadonlySet<string>, where: string): ZoneAmbience {
  const source: Fields = fields(value, where);
  return {
    loops: each(source['loops'], `${where}.loops`, (entry: unknown, entryWhere: string): AmbienceLoop => {
      const loop: Fields = fields(entry, entryWhere);
      return { sound: soundId(loop, 'sound', entryWhere), volume: ranged(loop, 'volume', 1, 0.01, LIMITS.volumeMax, entryWhere) };
    }),
    stingers: each(source['stingers'], `${where}.stingers`, (entry: unknown, entryWhere: string): AmbienceStinger => {
      const stinger: Fields = fields(entry, entryWhere);
      const minDelay: number = required(stinger, 'minDelay', 1, LIMITS.delayMax, entryWhere);
      const maxDelay: number = required(stinger, 'maxDelay', 1, LIMITS.delayMax, entryWhere);
      if (maxDelay < minDelay) throw new ContentError(entryWhere, 'maxDelay is below minDelay');
      return { sound: soundId(stinger, 'sound', entryWhere), volume: ranged(stinger, 'volume', 1, 0.01, LIMITS.volumeMax, entryWhere), minDelay, maxDelay, pitch: pitchRange(stinger, entryWhere), near: stingerNear(stinger, surfaces, entryWhere) };
    }),
    score: score(source, where),
  };
}

export function parseAudio(value: unknown, known: KnownIds): AudioDef {
  const where: string = 'audio';
  const source: Fields = fields(value, where);
  const defaults: CueDefaults = defaultsOf(source['defaults'], `${where}.defaults`);
  const read = (key: string, allowed: ReadonlySet<string>): CueTable => table(source, key, allowed, defaults, where);
  const zonesSource: unknown = source['ambience'];
  if (!isFields(zonesSource)) throw new ContentError(`${where}.ambience`, 'expected an object');
  const ambience: Map<string, ZoneAmbience> = new Map<string, ZoneAmbience>();
  for (const [id, entry] of Object.entries(zonesSource)) {
    if (!known.zones.has(id)) throw new ContentError(`${where}.ambience.${id}`, `unknown zone, expected one of ${[...known.zones].join(', ')}`);
    ambience.set(id, zone(entry, known.surfaces, `${where}.ambience.${id}`));
  }
  const targets: ReadonlySet<string> = withExtras(known.monsters, PLAYER_KEY, FALLBACK_KEY, ...BODY_MATERIALS);
  const items: ReadonlySet<string> = withExtras(known.rarities, GOLD_KEY);
  return {
    defaults,
    skillStart: read('skillStart', known.skills),
    skillImpact: read('skillImpact', known.skills),
    projectileSpawn: read('projectileSpawn', known.projectileSkills),
    projectileExpire: read('projectileExpire', known.projectileSkills),
    skillHit: read('skillHit', known.skills),
    areaStart: read('areaStart', known.areaSkills),
    areaPulse: read('areaPulse', known.areaSkills),
    areaStrike: read('areaStrike', known.areaSkills),
    areaEnd: read('areaEnd', known.endingSkills),
    brand: read('brand', known.skills),
    silent: silentSkills(source['silent'], known.skills, `${where}.silent`),
    hit: read('hit', targets),
    critHit: read('critHit', targets),
    guarded: read('guarded', new Set<string>(GUARD_OUTCOMES)),
    death: read('death', targets),
    aggro: read('aggro', known.monsters),
    drop: read('drop', items),
    pickup: read('pickup', items),
    notice: read('notice', new Set<string>(NOTICE_REASONS)),
    world: read('world', new Set<string>(WORLD_SOUND_EVENTS)),
    encounterNearing: read('encounterNearing', known.encounters),
    encounterShown: read('encounterShown', known.encounters),
    life: read('life', new Set<string>(LIFE_SOUND_EVENTS)),
    ui: read('ui', new Set<string>(UI_ACTIONS)),
    steps: read('steps', known.surfaces),
    tailwindKill: read('tailwindKill', known.tailwindTiers),
    tailwindRise: read('tailwindRise', known.tailwindTiers),
    ambience,
    lobby: zone(source['lobby'], known.surfaces, `${where}.lobby`),
  };
}

export function knownIdsOf(content: Content): KnownIds {
  const skills: string[] = [...content.skills.keys()];
  return {
    skills: new Set<string>(skills),
    projectileSkills: new Set<string>(skills.filter((id: string): boolean => content.skills.get(id)?.delivery.type === 'projectile')),
    areaSkills: new Set<string>(skills.filter((id: string): boolean => content.skills.get(id)?.delivery.type === 'area')),
    endingSkills: new Set<string>(skills.filter((id: string): boolean => content.skills.get(id)?.delivery.type === 'area' || content.skills.get(id)?.delivery.type === 'summon')),
    monsters: new Set<string>(content.monsters.keys()),
    rarities: new Set<string>(content.rarities.map((rarity: RarityDef): string => rarity.id)),
    zones: new Set<string>(content.zones.keys()),
    encounters: new Set<string>([...content.zones.values()].flatMap((zoneDef: ZoneDef): string[] => (zoneDef.void?.encounters ?? []).map((met: ZoneEncounter): string => met.id))),
    surfaces: new Set<string>(content.surfaces.keys()),
    tailwindTiers: new Set<string>(content.tailwind.tiers.map((tier: TailwindTier): string => tier.id)),
  };
}

export function loadAudio(content: Content): AudioDef {
  const parsed: AudioDef = parseAudio(audio, knownIdsOf(content));
  const ambience: Map<string, ZoneAmbience> = new Map(parsed.ambience);
  for (const [zoneId, host] of regionSources(regions)) {
    const bed: ZoneAmbience | undefined = ambience.get(host);
    if (bed !== undefined && content.zones.has(zoneId)) ambience.set(zoneId, bed);
  }
  return { ...parsed, ambience };
}
