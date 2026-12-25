import { companyCopy } from '../company.ts';
import { boonStatMods } from '../boons.ts';
import { EMPTY_BUFFER } from './press-buffer.ts';
import { calmFlash } from './flash-types.ts';
import { calmTailwind } from './tailwind.ts';
import type { GlitchDef } from '../content/glitches.ts';
import { loadGlitches } from '../content/glitches.ts';
import type { Content, ZoneDef } from '../content/types.ts';
import { plainHero } from '../appearance.ts';
import { heroOf } from '../hero.ts';
import { emptyEquipment, slotOf } from '../items.ts';
import { emptyLedger, makeItem } from './ledger.ts';
import { buildDescent } from './descent-path.ts';
import { zoneGrid } from '../nav/marker-bodies.ts';
import { createRng } from '../rng.ts';
import { defaultBar, startingSkills } from '../skill-book.ts';
import { copyVendors } from '../save.ts';
import type { SaveData } from '../save.ts';
import { computeStats, resolveSkillBar } from '../stats.ts';
import { heldGroup } from '../weapons.ts';
import { emptyPowerState, wornPowers, wornVariants } from '../powers.ts';
import { addToInventory } from './character.ts';
import { createFlasks } from './flasks.ts';
import { decodeExplored, exploredSize, stepExploration } from './exploration.ts';
import { spawnNpcs } from './dialogue.ts';
import { syncStoryWards } from './story-wards.ts';
import { dropOnGround } from './ground.ts';
import { createGlitchState, storyProgress } from './glitch.ts';
import { spawnPacks } from './monsters.ts';
import { startMoments } from './moments.ts';
import { emptyPathLog, markStart, readPathLog } from './path-log.ts';
import { settleQuests, startQuests } from './quests.ts';
import type { Equipment, ItemInstance, PlayerState, RespawnPoint, World } from './types.ts';
import { emptyStash } from './trade.ts';
import { shelveStash } from './shared-stash.ts';
import { copyTally, emptyTally } from '../tally.ts';
import { beginVoid, WAKE_FACING } from './wake.ts';
import { placePlayer, respawnExists, startZone } from './zones.ts';
import { restoreKept } from './portal-keep.ts';
import { portalFromSave } from './portal-save.ts';
import { copyRun, emptyRun } from './run-state.ts';
import { temperMods } from './run-temper.ts';
import { syncRunTrial } from './run-trial.ts';

export interface WorldOptions {
  readonly seed: number;
  readonly save: SaveData | null;
  readonly opening?: boolean;
  readonly hero?: string;
  readonly glitches?: GlitchDef;
  readonly firstId?: number;
  readonly now?: number;
  readonly stash?: readonly (ItemInstance | null)[] | null;
  readonly gold?: number | null;
}

const PLAYER_ID: number = 1;

export function freshPlayer(content: Content, save: SaveData | null, chosen: string | null): PlayerState {
  const equipped: Equipment = save === null ? emptyEquipment() : { ...save.equipped };
  const allocated: string[] = save === null ? [] : [...save.allocated];
  const changes: Record<string, string> = save === null ? {} : { ...save.changes };
  const level: number = save?.level ?? 1;
  const bar: (string | null)[] = save === null ? defaultBar(content) : [...save.bar];
  const flags: Record<string, string> = save === null ? { [content.player.dressedFlag]: 'yes' } : { ...save.flags };
  const extra = [...(save === null ? [] : temperMods(content.runTable.temper, save.run.temper)), ...boonStatMods(content, flags)];
  const stats = computeStats(content, level, equipped, allocated, extra);
  const inventory: (ItemInstance | null)[] = Array.from({ length: content.player.inventorySize }, (_: unknown, index: number): ItemInstance | null => save?.inventory[index] ?? null);
  return {
    kind: 'player',
    party: 0,
    hero: heroOf(content, save === null ? (chosen !== null && plainHero(chosen) ? chosen : null) : save.hero).id,
    ...(save?.appearance === undefined ? {} : { appearance: save.appearance }),
    wielding: heldGroup(content, equipped),
    id: PLAYER_ID,
    pos: { x: 0, z: 0 },
    facing: WAKE_FACING,
    knock: { x: 0, z: 0 },
    radius: content.player.radius,
    life: stats.maxLife,
    maxLife: stats.maxLife,
    action: null,
    pivot: null,
    cooldowns: {},
    stagger: 0,
    interrupts: 0,
    combo: null,
    root: 0,
    rootGrace: 0,
    knockGrace: 0,
    tempo: 1,
    tempoTime: 0,
    brand: null,
    burn: null,
    alive: true,
    deadTime: 0,
    moving: false,
    motion: 'still',
    gait: 0,
    mana: stats.maxMana,
    stats,
    bar,
    skills: resolveSkillBar(content, bar, allocated, wornPowers(content, equipped), wornVariants(content, equipped), heldGroup(content, equipped), changes, level, stats),
    level,
    xp: save?.xp ?? 0,
    gold: save?.gold ?? 0,
    skillPoints: save?.skillPoints ?? 0,
    allocated,
    changes,
    learned: save === null ? startingSkills(content) : [...save.learned],
    grantsTaken: save === null ? [] : [...save.grants],
    freeReset: save?.freeReset ?? true,
    company: companyCopy(save?.company),
    inventory,
    equipped,
    intent: { type: 'idle' },
    path: [],
    repathTimer: 0,
    buffered: EMPTY_BUFFER,
    held: [],
    invulnerable: 0,
    stridePhase: 0,
    strideGait: -1,
    walked: { x: 0, z: 0 },
    chase: { mark: { x: 0, z: 0 }, still: 0 },
    kills: save?.kills ?? 0,
    tally: save === null ? emptyTally() : copyTally(save.tally),
    flasks: createFlasks(content, save?.flasks ?? null, save?.flaskTiers ?? null),
    powers: emptyPowerState(),
    momentum: { skill: null, value: 0, quiet: 0 },
    leech: { at: 0, taken: 0 },
    death: null,
    respawn: { type: 'start' },
    tailwind: calmTailwind(),
    quests: save === null ? {} : { ...save.quests },
    flags,
    waypoints: save === null ? [] : [...save.waypoints],
    visited: save === null ? [] : save.visited.filter((id: string): boolean => content.zones.has(id)),
    heard: save === null ? [] : [...save.heard],
    explored: restoreExplored(content, save),
    exploredRevision: 0,
  };
}

function giveStartingItems(world: World, emptyHanded: boolean): void {
  const commonRarity: string | null = world.content.rarities[0]?.id ?? null;
  for (const baseId of world.content.player.startingItems) {
    if (emptyHanded && (world.content.itemBases.get(baseId)?.visual ?? null) !== null) continue;
    const worn: boolean = (world.content.itemBases.get(baseId)?.wear.length ?? 0) > 0;
    const item: ItemInstance | null = makeItem(world, 1, baseId, commonRarity, { kind: 'start', base: baseId }, worn ? createRng(world.nextItemUid) : world.rng);
    if (item === null) continue;
    const slot = slotOf(world.content, item);
    if (slot !== null && world.player.equipped[slot] === null) world.player.equipped[slot] = item;
    else addToInventory(world, item);
  }
  world.player.wielding = heldGroup(world.content, world.player.equipped);
  world.player.stats = computeStats(world.content, world.player.level, world.player.equipped, world.player.allocated, boonStatMods(world.content, world.player.flags));
  world.player.skills = resolveSkillBar(world.content, world.player.bar, world.player.allocated, wornPowers(world.content, world.player.equipped), wornVariants(world.content, world.player.equipped), world.player.wielding, world.player.changes, world.player.level, world.player.stats);
  world.player.maxLife = world.player.stats.maxLife;
  world.player.life = world.player.stats.maxLife;
  world.player.mana = world.player.stats.maxMana;
}

function savedZone(content: Content, save: SaveData | null, opening: boolean): ZoneDef {
  if (save !== null) return buildDescent(content, content.zones.get(save.zone) ?? startZone(content), save.run.active);
  const first: ZoneDef | undefined = opening && content.world.opening !== null ? content.zones.get(content.world.opening) : undefined;
  return first ?? startZone(content);
}

function restoreExplored(content: Content, save: SaveData | null): Record<string, Uint8Array> {
  const explored: Record<string, Uint8Array> = {};
  for (const [zoneId, text] of Object.entries(save?.explored ?? {})) {
    const zone: ZoneDef | undefined = content.zones.get(zoneId);
    const cells: Uint8Array | null = zone === undefined ? null : decodeExplored(text, exploredSize(zone));
    if (cells !== null) explored[zoneId] = cells;
  }
  return explored;
}

export function createWorld(content: Content, options: WorldOptions): World {
  const save: SaveData | null = options.save;
  const zone: ZoneDef = savedZone(content, save, options.opening === true);
  const respawn: RespawnPoint = save !== null && save.zone === zone.id && respawnExists(zone, save.respawn) ? save.respawn : { type: 'start' };
  const player: PlayerState = freshPlayer(content, save, options.hero ?? null);
  player.respawn = respawn;
  if (!player.visited.includes(zone.id)) player.visited.push(zone.id);
  const world: World = {
    content,
    zone,
    grid: zoneGrid(content, zone, player.flags),
    rng: createRng(options.seed),
    time: 0,
    player,
    heroes: [player],
    party: null,
    setAside: null,
    monsters: [],
    spawnedPacks: [],
    rankRun: { rolled: 0, ranked: false },
    roused: [],
    packReturns: [],
    cachesOpened: [],
    npcs: [],
    dialogue: null,
    projectiles: [],
    shots: [],
    hazards: [],
    echoes: [],
    minions: [],
    minionBrain: null,
    channels: [],
    areas: [],
    ground: [],
    nextId: Math.max(PLAYER_ID + 1, options.firstId ?? 0),
    nextItemUid: save?.nextItemUid ?? 1,
    ledger: emptyLedger(),
    nextPackId: 1,
    surge: save?.surge ?? 1,
    surgeTimer: null,
    wake: null,
    flash: calmFlash(),
    shift: { x: 0, z: 0 },
    trail: { x: 0, z: 0 },
    heading: { x: 0, z: 1 },
    voidWalked: 0,
    voidWaited: 0,
    encounters: [],
    shore: null,
    shoreBlocks: null,
    events: [],
    service: null,
    lastSaid: {},
    vendors: save === null ? {} : copyVendors(save.vendors),
    now: Math.max(options.now ?? 0, save?.porterClock ?? 0),
    porterUntil: save?.porterUntil ?? 0,
    porter: null,
    porterNextRoute: 0,
    porterTarget: null,
    lootFilter: {},
    satchel: Array.from({ length: content.trade.porter.capacity }, (_: unknown, index: number): ItemInstance | null => save?.satchel[index] ?? null),
    stash: save === null ? emptyStash(content) : [...save.stash],
    purse: save === null ? 0 : save.purse,
    tradeZone: zone.id,
    glitch: createGlitchState(options.glitches ?? loadGlitches(), options.seed, save?.glitch ?? null),
    path: save === null ? emptyPathLog() : readPathLog(save.path, new Set<string>(content.zones.keys())),
    moments: [],
    strikeTimer: 0,
    strikeMisses: 0,
    scene: null,
    wards: [],
    escort: null,
    portal: portalFromSave(save?.portal ?? null),
    run: save === null ? emptyRun() : copyRun(save.run),
    runTrial: null,
  };
  placePlayer(world);
  beginVoid(world, 'first');
  if (save === null) giveStartingItems(world, world.zone.void?.emptyHanded === true);
  for (const item of save?.spilled ?? []) dropOnGround(world, world.player.pos, { kind: 'item', item }).kept = true;
  if (options.stash !== undefined && options.stash !== null) shelveStash(world, options.stash);
  if (options.gold !== undefined && options.gold !== null) world.player.gold = options.gold;
  settleQuests(world);
  startQuests(world);
  spawnNpcs(world);
  if (!restoreKept(world)) spawnPacks(world);
  syncRunTrial(world);
  syncStoryWards(world, true);
  startMoments(world);
  stepExploration(world);
  world.glitch.progress = storyProgress(world);
  markStart(world);
  world.events = [];
  return world;
}
