import { VAULTS } from './regalia.ts';
import type { Fields } from './read.ts';
import type { RecoveryDef } from './combat-types.ts';
import type { PropWind } from './zone-types.ts';
import type { WardDef } from './scene-types.ts';
import { packMods } from './parse-combat.ts';
import { zoneGrade, zoneHaze } from './parse-look.ts';
import { byId, choice, colour, ContentError, each, fields, items as readItems, flag, nonNegative, nullableText, numeric, positive, text, textList } from './read.ts';
import type {
  ActDef,
  AtlasChain,
  AtlasDef,
  AtlasFeature,
  AtlasLabel,
  AtlasPoint,
  AtlasRoad,
  Condition,
  Content,
  LineDef,
  MapPlace,
  NpcDef,
  NpcRoutine,
  NpcStop,
  ObjectiveDef,
  ObjectiveBase,
  ObjectiveGift,
  PathObjective,
  PackMember,
  QuestDef,
  PackReturn,
  RestraintMark,
  RigClips,
  SurgeRules,
  TalkDef,
  ScalingPoint,
  XpBeyond,
  ScalingRamp,
  WorldDef,
  ZoneAmbience,
  ZoneCheckpoint,
  ZoneDef,
  ZoneDuel,
  ExitLook,
  ZoneExit,
  ZoneNpc,
  ZoneEdge,
  ZoneOutside,
  ZonePack,
  ZonePoint,
  ZoneProp,
  ZoneReturn,
  ZoneVoice,
  ZoneWalls,
  ZoneSize,
  ZoneWaypoint,
} from './types.ts';
import { remarks, service } from './parse-trade.ts';
import type { EarlyShore, GlimpsePiece, ShorePath, ShorePool, ShoreProp, ShoreRoom, VoidGlimpse, VoidShore, ZoneFlash, ZoneVoid, ZoneWake } from './story-types.ts';
import { ATLAS_FEATURE_KINDS, DUEL_GEAR, ZONE_KINDS } from './types.ts';
import { zoneScatter } from './parse-scatter.ts';
import { zoneBarrier } from './parse-barrier.ts';
import { encounter, storyFlags } from './parse-story.ts';
import { conditions } from './parse-conditions.ts';
import { conditionProblems } from './road.ts';
import { actEnd, drifts, retiredZones, triggers } from './parse-road.ts';
import { momentField } from './parse-moments.ts';
import { wardDef, zoneScenes } from './parse-scene.ts';
import { zoneFires, zoneHeroLight, zoneWeather } from './parse-weather.ts';
import { zoneTerrain } from './parse-terrain.ts';
import { zoneTunnels } from './parse-tunnel.ts';
import { zoneFalls } from './parse-fall.ts';
import { zoneFlash } from './parse-flash.ts';

function point(value: unknown, where: string): ZonePoint {
  const source: Fields = fields(value, where);
  return { x: numeric(source, 'x', where), z: numeric(source, 'z', where) };
}

function placedProps(value: unknown, where: string): readonly ZoneProp[] {
  const rim: ZoneProp[] = [];
  const placed: ZoneProp[] = [];
  for (const [index, entry] of readItems(value, where).entries()) {
    const path: string = `${where}[${index}]`;
    const source: Fields = fields(entry, path);
    const target: ZoneProp[] = source['rim'] !== undefined && flag(source, 'rim', path) ? rim : placed;
    target.push(zoneProp(source, path));
  }
  const props: ZoneProp[] = placed.concat(rim);
  if (props.filter((p: ZoneProp): boolean => p.vault !== undefined).length > 1) throw new ContentError(where, 'a zone holds one vault at most');
  for (const p of props) {
    const seal: string | undefined = p.vault?.seal;
    if (seal === undefined) continue;
    if (p.discovery?.flag === seal || !props.some((source: ZoneProp): boolean => source.vault === undefined && source.discovery?.flag === seal)) throw new ContentError(where, 'a vault needs a separate seal discovery and reward flag');
  }
  return props;
}

function zoneProp(value: unknown, where: string): ZoneProp {
  const source: Fields = fields(value, where);
  const when: readonly Condition[] = conditions(source, 'when', where);
  const wind: PropWind | undefined = propWind(source['wind'], `${where}.wind`);
  if (wind !== undefined && when.length > 0) throw new ContentError(`${where}.wind`, 'wind effects require a permanently placed prop');
  const clue: Fields | null = source['discovery'] === undefined ? null : fields(source['discovery'], where + '.discovery');
  const discovery = clue === null ? undefined : { flag: text(clue, 'flag', where), note: text(clue, 'note', where), ...(clue['relic'] === undefined ? {} : { relic: text(clue, 'relic', where) }) };
  const lock: Fields | null = source['vault'] === undefined ? null : fields(source['vault'], where + '.vault');
  const vault = lock === null ? undefined : { form: choice(lock, 'form', VAULTS, where), seal: text(lock, 'seal', where) };
  if (vault !== undefined && (discovery === undefined || !when.some((c): boolean => c.type === 'flag' && c.flag === vault.seal && !c.not && c.is === 'yes'))) throw new ContentError(where, 'a vault must reveal a discovery on its seal flag');
  return { ...(vault === undefined ? {} : { vault }), ...(discovery === undefined ? {} : { discovery }), prop: text(source, 'prop', where), x: numeric(source, 'x', where), z: numeric(source, 'z', where), y: numeric(source, 'y', where), rotationDegrees: numeric(source, 'rotationDegrees', where), when, ...(wind === undefined ? {} : { wind }) };
}

function propWind(value: unknown, where: string): PropWind | undefined {
  if (value === undefined) return undefined;
  const source: Fields = fields(value, where);
  const form: PropWind['form'] = choice(source, 'form', ['smoke', 'awning'], where);
  if (form === 'smoke') return { form };
  return { form, material: text(source, 'material', where), edgeZ: numeric(source, 'edgeZ', where), pinY: numeric(source, 'pinY', where), hemDepth: positive(source, 'hemDepth', where) };
}

function packMember(value: unknown, where: string): PackMember {
  const source: Fields = fields(value, where);
  return { monster: text(source, 'monster', where), count: numeric(source, 'count', where), mods: packMods(source, where) };
}

function packLevel(source: Fields, where: string): number {
  const level: number = positive(source, 'level', where);
  if (!Number.isInteger(level)) throw new ContentError(`${where}.level`, 'a pack level is a whole number');
  return level;
}

function pack(value: unknown, where: string): ZonePack {
  const source: Fields = fields(value, where);
  const row: Fields | null = source['row'] === undefined || source['row'] === null ? null : fields(source['row'], `${where}.row`);
  const route: Fields | null = source['patrol'] === undefined ? null : fields(source['patrol'], where + '.patrol');
  const patrol = route === null ? undefined : { chance: positive(route, 'chance', where), end: point(route['end'], where + '.patrol.end') };
  if (patrol !== undefined && (patrol.chance > 1 || source['waits'] !== undefined)) throw new ContentError(where, 'patrol needs an immediate pack and probability up to one');
  const base: ZonePack = { ...(patrol === undefined ? {} : { patrol }), x: numeric(source, 'x', where), z: numeric(source, 'z', where), members: each(source['members'], `${where}.members`, packMember), when: conditions(source, 'when', where) };
  const ranked: ZonePack = source['level'] === undefined ? base : { ...base, level: packLevel(source, where) };
  const waiting: ZonePack = source['waits'] === undefined ? ranked : { ...ranked, waits: { near: positive(fields(source['waits'], `${where}.waits`), 'near', `${where}.waits`) } };
  const named: ZonePack = source['rank'] === undefined ? waiting : { ...waiting, rank: text(source, 'rank', where) };
  return row === null ? named : { ...named, row: { x: numeric(row, 'x', `${where}.row`), z: numeric(row, 'z', `${where}.row`) } };
}

function packReturn(value: unknown, where: string): PackReturn | null {
  if (value === undefined || value === null) return null;
  const source: Fields = fields(value, where);
  return { after: positive(source, 'after', where), away: positive(source, 'away', where) };
}

function surgeRules(value: unknown, where: string): SurgeRules | null {
  if (value === undefined) throw new ContentError(where, 'expected surge rules, or null for a zone without surges');
  if (value === null) return null;
  const source: Fields = fields(value, where);
  return { delay: numeric(source, 'delay', where), surgesPerExtraMonster: numeric(source, 'surgesPerExtraMonster', where), maxExtraMonsters: numeric(source, 'maxExtraMonsters', where) };
}


function exitLook(value: unknown, where: string): ExitLook {
  switch (value) {
    case undefined:
    case 'ring':
      return 'ring';
    case 'mist':
      return 'mist';
    default:
      throw new ContentError(where, 'expected "ring" or "mist"');
  }
}

function zoneExit(value: unknown, where: string): ZoneExit {
  const source: Fields = fields(value, where);
  const requires: Condition[] = conditions(source, 'requires', where);
  return {
    requires,
    lockedHint: requires.length === 0 ? '' : text(source, 'lockedHint', where),
    hiddenWhenLocked: source['hiddenWhenLocked'] === undefined ? false : flag(source, 'hiddenWhenLocked', where),
    id: text(source, 'id', where),
    x: numeric(source, 'x', where),
    z: numeric(source, 'z', where),
    radius: positive(source, 'radius', where),
    to: text(source, 'to', where),
    toExit: text(source, 'toExit', where),
    arrival: point(source['arrival'], `${where}.arrival`),
    look: exitLook(source['look'], `${where}.look`),
    marker: nullableText(source, 'marker', where),
    ...(source['label'] === undefined ? {} : { label: text(source, 'label', where) }),
    ...(source['sets'] === undefined ? {} : { sets: storyFlags(source['sets'], `${where}.sets`) }),
  };
}

function zoneCheckpoint(value: unknown, where: string): ZoneCheckpoint {
  const source: Fields = fields(value, where);
  return { id: text(source, 'id', where), x: numeric(source, 'x', where), z: numeric(source, 'z', where), radius: positive(source, 'radius', where), marker: nullableText(source, 'marker', where) };
}

function npcRoutine(value: unknown, home: ZoneNpc, where: string): NpcRoutine {
  const source: Fields = fields(value, where);
  const stops: NpcStop[] = each(source['stops'], `${where}.stops`, (entry: unknown, at: string): NpcStop => {
    const stop: Fields = fields(entry, at);
    const place: ZonePoint = stop['at'] === undefined ? home : point(stop['at'], `${at}.at`);
    return {
      x: place.x,
      z: place.z,
      facingDegrees: stop['facingDegrees'] === undefined ? home.facingDegrees : numeric(stop, 'facingDegrees', at),
      wait: positive(stop, 'wait', at),
      action: nullableText(stop, 'action', at),
    };
  });
  if (stops.length === 0) throw new ContentError(`${where}.stops`, 'an NPC routine needs at least one stop');
  return { pace: positive(source, 'pace', where), idle: nullableText(source, 'idle', where), stops };
}

function npcWard(value: unknown, where: string): WardDef | false | undefined {
  if (value === undefined) return undefined;
  if (value === false) return false;
  return wardDef(value, where);
}

function zoneNpc(value: unknown, where: string): ZoneNpc {
  const source: Fields = fields(value, where);
  const ward: WardDef | false | undefined = npcWard(source['ward'], `${where}.ward`);
  const home: ZoneNpc = { npc: text(source, 'npc', where), ...point(value, where), facingDegrees: numeric(source, 'facingDegrees', where), when: conditions(source, 'when', where), leave: source['leave'] === undefined ? 0 : nonNegative(source, 'leave', where), ...(ward === undefined ? {} : { ward }) };
  return source['routine'] === undefined ? home : { ...home, routine: npcRoutine(source['routine'], home, `${where}.routine`) };
}

export function zoneNpcProblems(content: Content, flags: ReadonlySet<string>, zoneDef: ZoneDef): string[] {
  const problems: string[] = [];
  for (const placed of zoneDef.npcs) {
    const at: string = `zone ${zoneDef.id} npc ${placed.npc}`;
    const resident: NpcDef | undefined = content.npcs.get(placed.npc);
    if (resident === undefined) problems.push(`zone ${zoneDef.id} places unknown npc ${placed.npc}`);
    problems.push(...conditionProblems(content, flags, at, placed.when));
    const routine: NpcRoutine | undefined = placed.routine;
    if (routine === undefined || resident === undefined) continue;
    const actions: RigClips['actions'] | undefined = content.rigs.get(resident.rig)?.clips.actions;
    for (const action of [routine.idle, ...routine.stops.map((stop: NpcStop): string | null => stop.action)]) {
      if (action !== null && (actions === undefined || !Object.hasOwn(actions, action))) problems.push(`${at} uses unknown routine action ${action}`);
    }
  }
  return problems;
}

function zoneWaypoint(value: unknown, where: string): ZoneWaypoint | null {
  if (value === undefined) throw new ContentError(where, 'expected a waypoint, or null for a zone without one');
  if (value === null) return null;
  const source: Fields = fields(value, where);
  return { x: numeric(source, 'x', where), z: numeric(source, 'z', where), radius: positive(source, 'radius', where), marker: nullableText(source, 'marker', where) };
}

function markerSurfaces(value: unknown, where: string): Record<string, string> {
  if (value === undefined) return {};
  const source: Fields = fields(value, where);
  const mapped: Record<string, string> = {};
  for (const key of Object.keys(source)) mapped[key] = text(source, key, where);
  return mapped;
}

function zoneReturn(value: unknown, where: string): ZoneReturn | null {
  if (value === undefined || value === null) return null;
  const source: Fields = fields(value, where);
  return { zone: text(source, 'zone', where), exit: text(source, 'exit', where) };
}

function zoneDuel(value: unknown, where: string): ZoneDuel | null {
  if (value === undefined || value === null) return null;
  const source: Fields = fields(value, where);
  const home: ZoneReturn | null = zoneReturn(source['home'], `${where}.home`);
  if (home === null) throw new ContentError(`${where}.home`, 'a duel needs a home to return the hero to');
  return { rival: point(source['rival'], `${where}.rival`), home, gear: source['gear'] === undefined ? 'own' : choice(source, 'gear', DUEL_GEAR, where), heroDamage: source['heroDamage'] === undefined ? 1 : positive(source, 'heroDamage', where) };
}

function zoneVoice(value: unknown, where: string): ZoneVoice {
  const source: Fields = fields(value, where);
  const lines: string[] = textList(source, 'lines', where);
  if (lines.length === 0) throw new ContentError(`${where}.lines`, 'a voice needs at least one line');
  return { id: text(source, 'id', where), x: numeric(source, 'x', where), z: numeric(source, 'z', where), radius: positive(source, 'radius', where), lines, when: conditions(source, 'when', where) };
}

function zoneAmbience(value: unknown, where: string): ZoneAmbience {
  const source: Fields = fields(value, where);
  return {
    background: text(source, 'background', where),
    abyss: text(source, 'abyss', where),
    fogNear: numeric(source, 'fogNear', where),
    fogFar: numeric(source, 'fogFar', where),
    skyColor: text(source, 'skyColor', where),
    groundColor: text(source, 'groundColor', where),
    skyIntensity: numeric(source, 'skyIntensity', where),
    keyColor: text(source, 'keyColor', where),
    keyIntensity: numeric(source, 'keyIntensity', where),
    grade: zoneGrade(source['grade'], `${where}.grade`),
    haze: zoneHaze(source['haze'], text(source, 'skyColor', where), `${where}.haze`),
  };
}

function zoneWake(value: unknown, where: string): ZoneWake | null {
  if (value === undefined || value === null) return null;
  const source: Fields = fields(value, where);
  const front: number = positive(source, 'front', where);
  if (front > 1) throw new ContentError(`${where}.front`, 'expected a share of the rise, at most 1');
  return { still: positive(source, 'still', where), stir: positive(source, 'stir', where), rise: positive(source, 'rise', where), front, settle: positive(source, 'settle', where), hurry: positive(source, 'hurry', where) };
}

function shoreProp(value: unknown, where: string): ShoreProp {
  const source: Fields = fields(value, where);
  return { prop: text(source, 'prop', where), x: numeric(source, 'x', where), z: numeric(source, 'z', where), rotationDegrees: numeric(source, 'rotationDegrees', where), scale: source['scale'] === undefined ? 1 : positive(source, 'scale', where) };
}

function shorePool(value: unknown, where: string): ShorePool {
  const source: Fields = fields(value, where);
  return { surface: text(source, 'surface', where), x: numeric(source, 'x', where), z: numeric(source, 'z', where), width: positive(source, 'width', where), length: positive(source, 'length', where), rotationDegrees: source['rotationDegrees'] === undefined ? 0 : numeric(source, 'rotationDegrees', where) };
}

function glimpsePiece(value: unknown, where: string): GlimpsePiece {
  const source: Fields = fields(value, where);
  return { prop: text(source, 'prop', where), x: numeric(source, 'x', where), z: numeric(source, 'z', where), rotationDegrees: numeric(source, 'rotationDegrees', where), scale: source['scale'] === undefined ? 1 : positive(source, 'scale', where) };
}

function voidGlimpse(value: unknown, where: string): VoidGlimpse {
  const source: Fields = fields(value, where);
  const pieces: GlimpsePiece[] = each(source['pieces'], `${where}.pieces`, glimpsePiece);
  if (pieces.length === 0) throw new ContentError(`${where}.pieces`, 'expected at least one piece');
  return { pieces };
}

function shorePath(value: unknown, where: string): ShorePath | null {
  if (value === undefined || value === null) return null;
  const source: Fields = fields(value, where);
  return { surface: text(source, 'surface', where), width: positive(source, 'width', where), length: positive(source, 'length', where), sway: nonNegative(source, 'sway', where), rubble: source['rubble'] === undefined ? [] : textList(source, 'rubble', where) };
}

function shoreRoom(value: unknown, where: string): ShoreRoom | null {
  if (value === undefined || value === null) return null;
  const source: Fields = fields(value, where);
  return { half: positive(source, 'half', where), depth: positive(source, 'depth', where), margin: nonNegative(source, 'margin', where) };
}

function earlyShore(value: unknown, where: string): EarlyShore | null {
  if (value === undefined || value === null) return null;
  const source: Fields = fields(value, where);
  return { when: conditions(source, 'when', where), after: positive(source, 'after', where), stray: positive(source, 'stray', where) };
}

function voidShore(value: unknown, where: string): VoidShore | null {
  if (value === undefined || value === null) return null;
  const source: Fields = fields(value, where);
  return { when: conditions(source, 'when', where), early: earlyShore(source['early'], `${where}.early`), ahead: positive(source, 'ahead', where), thin: positive(source, 'thin', where), surface: source['surface'] === undefined ? null : text(source, 'surface', where), ambience: zoneAmbience(source['ambience'], `${where}.ambience`), props: each(source['props'] ?? [], `${where}.props`, shoreProp), pools: each(source['pools'] ?? [], `${where}.pools`, shorePool), path: shorePath(source['path'], `${where}.path`), room: shoreRoom(source['room'], `${where}.room`), rain: source['rain'] === undefined ? 0 : nonNegative(source, 'rain', where) };
}

function zoneVoid(value: unknown, where: string): ZoneVoid {
  const source: Fields = fields(value, where);
  const wander: Fields = fields(source['wander'], `${where}.wander`);
  return {
    span: positive(source, 'span', where),
    wake: zoneWake(source['wake'], `${where}.wake`),
    heading: positive(source, 'heading', where),
    wander: { degrees: positive(wander, 'degrees', `${where}.wander`), seconds: positive(wander, 'seconds', `${where}.wander`), farther: positive(wander, 'farther', `${where}.wander`) },
    sets: storyFlags(source['sets'], `${where}.sets`),
    encounters: [...byId(each(source['encounters'] ?? [], `${where}.encounters`, encounter), `${where}.encounters`).values()],
    shore: voidShore(source['shore'], `${where}.shore`),
    glimpses: each(source['glimpses'] ?? [], `${where}.glimpses`, voidGlimpse),
    emptyHanded: source['emptyHanded'] === undefined ? false : flag(source, 'emptyHanded', where),
  };
}

function zoneOutside(value: unknown, where: string): ZoneOutside | null {
  if (value === null || value === undefined) return null;
  const source: Fields = fields(value, where);
  return { surface: text(source, 'surface', where), reach: positive(source, 'reach', where), edge: zoneEdge(source['edge'], `${where}.edge`), barrier: zoneBarrier(source['barrier'], `${where}.barrier`) };
}

function zoneEdge(value: unknown, where: string): ZoneEdge | null {
  if (value === undefined || value === null) return null;
  const source: Fields = fields(value, where);
  return { props: textList(source, 'props', where), gap: numeric(source, 'gap', where), exitClear: numeric(source, 'exitClear', where) };
}

function zoneWalls(value: unknown, where: string): ZoneWalls | null {
  if (value === null) return null;
  const walls: Fields = fields(value, where);
  return { tall: textList(walls, 'tall', where), low: text(walls, 'low', where), corner: text(walls, 'corner', where), halfThickness: numeric(walls, 'halfThickness', where) };
}

export function zone(value: unknown, where: string): ZoneDef {
  const source: Fields = fields(value, where);
  const floorFields: Fields = fields(source['floors'], `${where}.floors`);
  const floors: Record<string, string> = {};
  for (const key of Object.keys(floorFields)) floors[key] = text(floorFields, key, `${where}.floors`);
  const tiles: string[] = textList(source, 'tiles', where);
  const width: number = tiles[0]?.length ?? 0;
  if (width === 0 || tiles.some((row: string): boolean => row.length !== width)) throw new ContentError(`${where}.tiles`, 'every row must have the same length');
  const kind: ZoneDef['kind'] = choice(source, 'kind', ZONE_KINDS, where);
  const packs: ZonePack[] = each(source['packs'], `${where}.packs`, pack);
  const surge: SurgeRules | null = surgeRules(source['surge'], `${where}.surge`);
  if (kind === 'town' && (packs.length > 0 || surge !== null)) throw new ContentError(where, 'a town is safe: it cannot have packs or surges');
  if (kind === 'void' && (packs.length > 0 || surge !== null)) throw new ContentError(where, 'a void is empty: it cannot have packs or surges');
  if (kind === 'void' && [source['npcs'], source['checkpoints'], source['props'], source['scatter']].some((list: unknown): boolean => Array.isArray(list) && list.length > 0)) throw new ContentError(where, 'a void recentres around the hero: it cannot hold npcs, checkpoints or props');
  if (kind === 'void' && source['waypoint'] !== null && source['waypoint'] !== undefined) throw new ContentError(`${where}.waypoint`, 'a void recentres around the hero: it cannot hold a waypoint');
  if ((kind === 'void') !== (source['void'] !== undefined && source['void'] !== null)) throw new ContentError(`${where}.void`, kind === 'void' ? 'a void zone needs its void rules' : 'only a void zone has void rules');
  const flash: ZoneFlash | null = zoneFlash(source['flash'], `${where}.flash`);
  if (flash !== null && (kind !== 'wild' || packs.length > 0 || surge !== null || source['moments'] !== undefined)) throw new ContentError(`${where}.flash`, 'a flash is a quiet wild zone: no packs, surge or moments');
  const level: number = positive(source, 'level', where);
  const levelUpTo: number = source['levelUpTo'] === undefined ? level : positive(source, 'levelUpTo', where);
  if (levelUpTo < level) throw new ContentError(`${where}.levelUpTo`, 'a zone cannot follow the hero below its own level');
  return {
    id: text(source, 'id', where),
    name: text(source, 'name', where),
    kind,
    level,
    levelUpTo,
    stormTier: source['stormTier'] === undefined ? 0 : nonNegative(source, 'stormTier', where),
    cellSize: positive(source, 'cellSize', where),
    floorHeight: numeric(source, 'floorHeight', where),
    terrain: zoneTerrain(source['terrain'], `${where}.terrain`, tiles, positive(source, 'cellSize', where)),
    tiles,
    grewFrom: source['grewFrom'] === undefined ? null : zoneSize(source['grewFrom'], `${where}.grewFrom`, tiles),
    floors,
    outside: zoneOutside(source['outside'], `${where}.outside`),
    walls: zoneWalls(source['walls'], `${where}.walls`),
    props: placedProps(source['props'], `${where}.props`),
    scatter: source['scatter'] === undefined ? [] : each(source['scatter'], `${where}.scatter`, zoneScatter),
    playerStart: point(source['playerStart'], `${where}.playerStart`),
    packs,
    packReturn: packReturn(source['packReturn'], `${where}.packReturn`),
    ranks: source['ranks'] === undefined ? false : flag(source, 'ranks', where),
    surge,
    exits: [...byId(each(source['exits'], `${where}.exits`, zoneExit), `${where}.exits`).values()],
    checkpoints: [...byId(each(source['checkpoints'], `${where}.checkpoints`, zoneCheckpoint), `${where}.checkpoints`).values()],
    waypoint: zoneWaypoint(source['waypoint'], `${where}.waypoint`),
    markerSurfaces: markerSurfaces(source['markerSurfaces'], `${where}.markerSurfaces`),
    portalSpot: source['portalSpot'] === undefined || source['portalSpot'] === null ? null : point(source['portalSpot'], `${where}.portalSpot`),
    deathReturn: zoneReturn(source['deathReturn'], `${where}.deathReturn`),
    restoresOnEntry: source['restoresOnEntry'] === undefined ? false : flag(source, 'restoresOnEntry', where),
    duel: zoneDuel(source['duel'], `${where}.duel`),
    npcs: each(source['npcs'], `${where}.npcs`, zoneNpc),
    voices: source['voices'] === undefined ? [] : [...byId(each(source['voices'], `${where}.voices`, zoneVoice), `${where}.voices`).values()],
    scenes: zoneScenes(source['scenes'], `${where}.scenes`),
    ambience: zoneAmbience(source['ambience'], `${where}.ambience`),
    void: kind === 'void' ? zoneVoid(source['void'], `${where}.void`) : null,
    flash,
    drifts: drifts(source['drifts'], `${where}.drifts`),
    triggers: triggers(source['triggers'], `${where}.triggers`),
    moments: momentField(source['moments'], `${where}.moments`),
    weather: zoneWeather(source['weather'], `${where}.weather`),
    heroLight: zoneHeroLight(source['heroLight'], `${where}.heroLight`),
    fires: zoneFires(source['fires'], `${where}.fires`),
    tunnels: zoneTunnels(source['tunnels'], `${where}.tunnels`),
    falls: zoneFalls(source['falls'], `${where}.falls`),
  };
}

export function line(value: unknown, where: string): LineDef {
  const source: Fields = fields(value, where);
  const spoken: string = text(source, 'text', where);
  if (spoken.trim() === '') throw new ContentError(`${where}.text`, 'a line needs words');
  return { id: text(source, 'id', where), speaker: text(source, 'speaker', where), text: spoken };
}

function talk(value: unknown, where: string): TalkDef {
  const source: Fields = fields(value, where);
  const lines: string[] = textList(source, 'lines', where);
  if (lines.length === 0) throw new ContentError(`${where}.lines`, 'a conversation needs at least one line');
  const once: boolean = flag(source, 'once', where);
  const pick: boolean = source['pick'] === undefined ? false : flag(source, 'pick', where);
  if (once && pick) throw new ContentError(`${where}.pick`, 'a conversation told once is told whole, not picked from');
  return { id: text(source, 'id', where), once, pick, when: conditions(source, 'when', where), lines };
}

function npc(value: unknown, where: string): NpcDef {
  const source: Fields = fields(value, where);
  return {
    id: text(source, 'id', where),
    name: text(source, 'name', where),
    title: text(source, 'title', where),
    rig: text(source, 'rig', where),
    scale: positive(source, 'scale', where),
    tint: text(source, 'tint', where),
    color: text(source, 'color', where),
    gear: textList(source, 'gear', where),
    wear: textList(source, 'wear', where),
    talks: each(source['talks'], `${where}.talks`, talk),
    service: service(source, where),
    ...(source['tends'] === undefined ? {} : { tends: choice(source, 'tends', ['vault'] as const, where) }),
    remarks: remarks(source, where),
    faction: nullableText(source, 'faction', where),
  };
}

export function npcs(value: unknown, where: string): Map<string, NpcDef> {
  const defs: Map<string, NpcDef> = byId(each(value, where, npc), where);
  byId(
    [...defs.values()].flatMap((def: NpcDef): readonly TalkDef[] => def.talks),
    `${where} talks`,
  );
  return defs;
}

function mapPlace(value: unknown, where: string): MapPlace {
  const source: Fields = fields(value, where);
  return { zone: text(source, 'zone', where), x: numeric(source, 'x', where), y: numeric(source, 'y', where), label: nullableText(source, 'label', where), chain: nullableText(source, 'chain', where), when: conditions(source, 'when', where) };
}

function atlasChain(value: unknown, where: string): AtlasChain {
  const source: Fields = fields(value, where);
  return { id: text(source, 'id', where), tint: colour(source, 'tint', where) };
}

function atlasPoint(value: unknown, where: string): AtlasPoint {
  const source: Fields = fields(value, where);
  return { x: numeric(source, 'x', where), y: numeric(source, 'y', where) };
}

function atlasRoad(value: unknown, where: string): AtlasRoad {
  const source: Fields = fields(value, where);
  return { from: text(source, 'from', where), to: text(source, 'to', where), via: each(source['via'], `${where}.via`, atlasPoint) };
}

function atlasFeature(value: unknown, where: string): AtlasFeature {
  const source: Fields = fields(value, where);
  const points: AtlasPoint[] = each(source['points'], `${where}.points`, atlasPoint);
  if (points.length < 2) throw new ContentError(`${where}.points`, 'a map feature needs at least two points');
  return { kind: choice(source, 'kind', ATLAS_FEATURE_KINDS, where), points };
}

function atlasLabel(value: unknown, where: string): AtlasLabel {
  const source: Fields = fields(value, where);
  return { text: text(source, 'text', where), x: numeric(source, 'x', where), y: numeric(source, 'y', where), size: positive(source, 'size', where), tilt: numeric(source, 'tilt', where) };
}

function atlas(value: unknown, where: string): AtlasDef {
  const source: Fields = fields(value, where);
  return {
    width: positive(source, 'width', where),
    height: positive(source, 'height', where),
    compass: atlasPoint(source['compass'], `${where}.compass`),
    places: each(source['places'], `${where}.places`, mapPlace),
    chains: source['chains'] === undefined ? [] : each(source['chains'], `${where}.chains`, atlasChain),
    roads: each(source['roads'], `${where}.roads`, atlasRoad),
    features: each(source['features'], `${where}.features`, atlasFeature),
    labels: each(source['labels'], `${where}.labels`, atlasLabel),
  };
}

function act(value: unknown, where: string): ActDef {
  const source: Fields = fields(value, where);
  return { id: text(source, 'id', where), title: text(source, 'title', where), name: text(source, 'name', where), atlas: atlas(source['atlas'], `${where}.atlas`), end: actEnd(source['end'], `${where}.end`) };
}

function objectiveGift(value: unknown, where: string): ObjectiveGift | null {
  if (value === undefined || value === null) return null;
  const source: Fields = fields(value, where);
  const items: number = positive(source, 'items', where);
  if (!Number.isInteger(items)) throw new ContentError(where, 'expected a whole number of items');
  return { rarity: text(source, 'rarity', where), items };
}

function restraintMark(value: unknown, where: string): RestraintMark {
  const when: readonly Condition[] = conditions(fields(value, where), 'when', where);
  if (when.some((condition: Condition): boolean => condition.type === 'restraint')) throw new ContentError(`${where}.when`, 'a restraint mark cannot depend on restraint');
  return { when };
}

function meanwhile(source: Fields, where: string): Pick<ObjectiveBase, 'meanwhile'> {
  if (source['meanwhile'] === undefined) return {};
  if (nullableText(source, 'waiting', where) === null) throw new ContentError(`${where}.meanwhile`, 'a place to go meanwhile needs a waiting line');
  return { meanwhile: text(source, 'meanwhile', where) };
}

function pathObjective(value: unknown, where: string): PathObjective {
  const source: Fields = fields(value, where);
  const type: PathObjective['type'] = choice(source, 'type', ['talk', 'reach', 'defeat', 'moment'] as const, where);
  const id: string = text(source, 'id', where);
  const shown: string = text(source, 'text', where);
  const waiting: string = nullableText(source, 'waiting', where) ?? '';
  const when: Condition[] = conditions(source, 'when', where);
  const sets: Record<string, string> = storyFlags(source['sets'], `${where}.sets`);
  const gift: ObjectiveGift | null = objectiveGift(source['gift'], `${where}.gift`);
  const base: ObjectiveBase = { id, text: shown, waiting, ...meanwhile(source, where), when, sets, gift };
  if (type === 'talk') return { type, ...base, npc: text(source, 'npc', where), talk: nullableText(source, 'talk', where) };
  if (type === 'defeat') return { type, ...base, monster: text(source, 'monster', where) };
  if (type === 'moment') return { type, ...base };
  return { type, ...base, zone: text(source, 'zone', where), x: numeric(source, 'x', where), z: numeric(source, 'z', where), radius: positive(source, 'radius', where) };
}

function objective(value: unknown, where: string): ObjectiveDef {
  const source: Fields = fields(value, where);
  if (source['type'] !== 'either') return pathObjective(value, where);
  const paths: PathObjective[] = [...byId(each(source['paths'], `${where}.paths`, pathObjective), `${where}.paths`).values()];
  if (paths.length < 2) throw new ContentError(`${where}.paths`, 'an either objective needs at least two paths');
  return { type: 'either', id: text(source, 'id', where), text: text(source, 'text', where), waiting: nullableText(source, 'waiting', where) ?? '', ...meanwhile(source, where), when: conditions(source, 'when', where), sets: storyFlags(source['sets'], `${where}.sets`), gift: objectiveGift(source['gift'], `${where}.gift`), paths };
}

export function quest(value: unknown, where: string): QuestDef {
  const source: Fields = fields(value, where);
  const objectives: ObjectiveDef[] = [...byId(each(source['objectives'], `${where}.objectives`, objective), `${where}.objectives`).values()];
  if (objectives.length === 0) throw new ContentError(`${where}.objectives`, 'a quest needs at least one objective');
  return { id: text(source, 'id', where), name: text(source, 'name', where), requires: textList(source, 'requires', where), when: conditions(source, 'when', where), closes: conditions(source, 'closes', where), objectives };
}

function scalingRamp(value: unknown, where: string): ScalingRamp | null {
  if (value === undefined || value === null) return null;
  const source: Fields = fields(value, where);
  const from: number = positive(source, 'from', where);
  const to: number = positive(source, 'to', where);
  if (to <= from) throw new ContentError(`${where}.to`, 'a ramp must end at a higher level than it starts');
  return { from, to, lifePerLevel: nonNegative(source, 'lifePerLevel', where), damagePerLevel: nonNegative(source, 'damagePerLevel', where) };
}

function xpBeyond(value: unknown, where: string): XpBeyond | null {
  if (value === undefined || value === null) return null;
  const source: Fields = fields(value, where);
  const from: number = positive(source, 'from', where);
  if (!Number.isInteger(from)) throw new ContentError(`${where}.from`, 'expected a whole level');
  const growth: number = positive(source, 'growth', where);
  if (growth < 1) throw new ContentError(`${where}.growth`, 'experience above the level cannot shrink from one level to the next');
  return { from, growth, lift: positive(source, 'lift', where) };
}

function scalingPoint(value: unknown, where: string): ScalingPoint {
  const source: Fields = fields(value, where);
  const level: number = positive(source, 'level', where);
  if (!Number.isInteger(level)) throw new ContentError(`${where}.level`, 'expected a whole level');
  return { level, times: positive(source, 'times', where) };
}

function lifeTimes(value: unknown, where: string): ScalingPoint[] {
  if (value === undefined) return [];
  const points: ScalingPoint[] = each(value, where, scalingPoint);
  points.forEach((entry: ScalingPoint, index: number): void => {
    const before: ScalingPoint | undefined = points[index - 1];
    if (before !== undefined && entry.level <= before.level) throw new ContentError(`${where}[${index}].level`, 'levels must rise from one point to the next');
  });
  return points;
}

function recoveryDef(value: unknown, where: string): RecoveryDef {
  const source: Fields = fields(value, where);
  const share = (key: string): number => {
    const scale: number = positive(source, key, where);
    if (scale > 1) throw new ContentError(`${where}.${key}`, 'expected a share from 0 to 1 of the hold a normal monster takes');
    return scale;
  };
  return {
    magicWindow: positive(source, 'magicWindow', where),
    rareWindow: positive(source, 'rareWindow', where),
    stunCap: positive(source, 'stunCap', where),
    magicCap: positive(source, 'magicCap', where),
    rareCap: positive(source, 'rareCap', where),
    breakDuration: positive(source, 'breakDuration', where),
    breakRest: positive(source, 'breakRest', where),
    resistantGain: share('resistantGain'),
    lightGain: positive(source, 'lightGain', where),
    maxGain: share('maxGain'),
    window: positive(source, 'window', where), perHeld: nonNegative(source, 'perHeld', where), fade: positive(source, 'fade', where), interruptRest: nonNegative(source, 'interruptRest', where), elite: share('elite'), boss: share('boss'), stunRest: nonNegative(source, 'stunRest', where), stunElite: share('stunElite'), stunBoss: share('stunBoss'), leechElite: share('leechElite'), leechBoss: share('leechBoss'), leechCap: share('leechCap'), pullSpares: positive(source, 'pullSpares', where) };
}

function zoneSize(value: unknown, where: string, tiles: readonly string[]): ZoneSize {
  const source: Fields = fields(value, where);
  const columns: number = positive(source, 'columns', where);
  const rows: number = positive(source, 'rows', where);
  if (!Number.isInteger(columns) || !Number.isInteger(rows)) throw new ContentError(where, 'expected whole tile counts');
  if (columns > (tiles[0]?.length ?? 0) || rows > tiles.length) throw new ContentError(where, 'a zone only grows: its earlier size fits inside its tiles');
  return { columns, rows };
}

export function worldDef(value: unknown, where: string): WorldDef {
  const source: Fields = fields(value, where);
  const scaling: Fields = fields(source['scaling'], `${where}.scaling`);
  const party: Fields = fields(source['party'], `${where}.party`);
  return {
    acts: [...byId(each(source['acts'], `${where}.acts`, act), `${where}.acts`).values()],
    start: text(source, 'start', where),
    town: text(source, 'town', where),
    opening: nullableText(source, 'opening', where),
    legacyFlags: storyFlags(source['legacyFlags'], `${where}.legacyFlags`),
    retired: retiredZones(source['retired'], `${where}.retired`),
    withheld: source['withheld'] === undefined ? [] : textList(source, 'withheld', where),
    restraint: source['restraint'] === undefined ? [] : each(source['restraint'], `${where}.restraint`, restraintMark),
    recovery: recoveryDef(source['recovery'], `${where}.recovery`),
    storyWard: wardDef(source['storyWard'], `${where}.storyWard`),
    party: {
      range: positive(party, 'range', `${where}.party`),
      xpPerMember: nonNegative(party, 'xpPerMember', `${where}.party`),
      lifePerMember: nonNegative(party, 'lifePerMember', `${where}.party`),
    },
    scaling: {
      lifePerLevel: numeric(scaling, 'lifePerLevel', `${where}.scaling`),
      damagePerLevel: numeric(scaling, 'damagePerLevel', `${where}.scaling`),
      xpPerLevel: numeric(scaling, 'xpPerLevel', `${where}.scaling`),
      xpBeyond: xpBeyond(scaling['xpBeyond'], `${where}.scaling.xpBeyond`),
      ramp: scalingRamp(scaling['ramp'], `${where}.scaling.ramp`),
      lifeTimes: lifeTimes(scaling['lifeTimes'], `${where}.scaling.lifeTimes`),
    },
  };
}
