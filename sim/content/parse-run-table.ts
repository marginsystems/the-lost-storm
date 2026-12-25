import type { MonsterModDef } from './combat-types.ts';
import { bossAffinity } from './parse-boss.ts';
import { companionProblems, companions } from './parse-companions.ts';
import { statMod } from './parse-mods.ts';
import { modPair } from './parse-ranks.ts';
import { apartProblems } from './run-apart.ts';
import { stairProblems, stairRules } from './parse-stair.ts';
import { vowProblems, vowTiers } from './parse-vows.ts';
import type { Fields } from './read.ts';
import { choice, ContentError, each, fields, nonNegative, positive, share, text, textList } from './read.ts';
import type { BannerPay, DepthLaw, ForgeDef, ForgeTarget, RunCondition, RunDepthsDef, RunFamily, RunPricing, RunReward, RunRise, RunShape, RunTableDef, RunTemperDef, TemperPillarDef, WardenKind } from './run-table-types.ts';
import { FORK_POWERS, RUN_PICKS, TEMPER_PILLARS } from './run-table-types.ts';
import { ITEM_SLOTS, ITEM_STATS } from './types.ts';
import { leanOf } from './lean-rules.ts';
import type { Content, MonsterDef, SkillDef, ZoneDef } from './types.ts';

const RUN_LAWS = { leaderItems: 4, withBanners: 7 } as const;

function optional(source: Fields, key: string, where: string): number {
  return source[key] === undefined ? 0 : nonNegative(source, key, where);
}

function whole(source: Fields, key: string, where: string): number {
  const value: number = nonNegative(source, key, where);
  if (!Number.isInteger(value)) throw new ContentError(`${where}.${key}`, 'expected a whole number');
  return value;
}

function wholePositive(source: Fields, key: string, where: string): number {
  const value: number = positive(source, key, where);
  if (!Number.isInteger(value)) throw new ContentError(`${where}.${key}`, 'expected a whole number');
  return value;
}

function rise(value: unknown, where: string): RunRise {
  const source: Fields = fields(value, where);
  return { monster: text(source, 'monster', where), chance: share(source, 'chance', where) };
}

function shape(value: unknown, where: string): RunShape {
  const source: Fields = fields(value, where);
  const fill: unknown = source['fill'];
  if (fill !== undefined && typeof fill !== 'boolean') throw new ContentError(`${where}.fill`, 'expected true or false');
  return {
    rankChance: optional(source, 'rankChance', where),
    grow: optional(source, 'grow', where),
    mods: source['mods'] === undefined ? [] : textList(source, 'mods', where),
    life: optional(source, 'life', where),
    damage: optional(source, 'damage', where),
    fill: fill === true,
    lean: optional(source, 'lean', where),
    rise: source['rise'] === undefined ? null : rise(source['rise'], `${where}.rise`),
  };
}

function reward(value: unknown, where: string): RunReward {
  const source: Fields = fields(value, where);
  return { xp: nonNegative(source, 'xp', where), gold: nonNegative(source, 'gold', where), items: nonNegative(source, 'items', where), rarity: share(source, 'rarity', where) };
}

function condition(value: unknown, where: string): RunCondition {
  const source: Fields = fields(value, where);
  return {
    id: text(source, 'id', where),
    name: text(source, 'name', where),
    text: text(source, 'text', where),
    price: positive(source, 'price', where),
    danger: nonNegative(source, 'danger', where),
    pick: source['pick'] === undefined ? 'none' : choice(source, 'pick', RUN_PICKS, where),
    shape: shape(source['shape'], `${where}.shape`),
    reward: reward(source['reward'], `${where}.reward`),
    excludes: source['excludes'] === undefined ? [] : textList(source, 'excludes', where),
  };
}

function pricing(value: unknown, where: string): RunPricing {
  const source: Fields = fields(value, where);
  const steps: number[] = each(source['steps'], `${where}.steps`, (entry: unknown, entryWhere: string): number => {
    if (typeof entry !== 'number' || !Number.isFinite(entry) || entry <= 0) throw new ContentError(entryWhere, 'expected a number above zero');
    return entry;
  });
  return { share: positive(source, 'share', where), steps, round: positive(source, 'round', where), least: positive(source, 'least', where) };
}

function depths(value: unknown, where: string): RunDepthsDef {
  const source: Fields = fields(value, where);
  const clearShare: number = share(source, 'clearShare', where);
  if (clearShare <= 0) throw new ContentError(`${where}.clearShare`, 'expected a number above zero');
  return {
    baseLevel: wholePositive(source, 'baseLevel', where),
    levelStep: nonNegative(source, 'levelStep', where),
    max: wholePositive(source, 'max', where),
    lifePerDepth: nonNegative(source, 'lifePerDepth', where),
    recoveryPerDepth: nonNegative(source, 'recoveryPerDepth', where),
    maxRecoveryRate: positive(source, 'maxRecoveryRate', where),
    damagePerDepth: nonNegative(source, 'damagePerDepth', where),
    rankChancePerDepth: nonNegative(source, 'rankChancePerDepth', where),
    goldPerDepth: nonNegative(source, 'goldPerDepth', where),
    itemsPerDepth: nonNegative(source, 'itemsPerDepth', where),
    xpPerDepth: nonNegative(source, 'xpPerDepth', where),
    baseRarity: share(source, 'baseRarity', where),
    rarityPerDepth: share(source, 'rarityPerDepth', where),
    clearShare,
    wardenLife: positive(source, 'wardenLife', where),
    wardenSize: positive(source, 'wardenSize', where),
    clearGoldBase: nonNegative(source, 'clearGoldBase', where),
    clearGoldPerDepth: nonNegative(source, 'clearGoldPerDepth', where),
  };
}

function temperPillar(value: unknown, where: string): TemperPillarDef {
  const source: Fields = fields(value, where);
  const mods = each(source['mods'], `${where}.mods`, statMod);
  if (mods.length === 0) throw new ContentError(`${where}.mods`, 'expected at least one stat modifier');
  return {
    id: choice(source, 'id', TEMPER_PILLARS, where),
    name: text(source, 'name', where),
    mods,
  };
}

function temper(value: unknown, where: string): RunTemperDef {
  const source: Fields = fields(value, where);
  const maxMarks: number = wholePositive(source, 'maxMarks', where);
  const marksPerDepth: number = nonNegative(source, 'marksPerDepth', where);
  const marksPerClear: number = nonNegative(source, 'marksPerClear', where);
  const pillarMax: number = wholePositive(source, 'pillarMax', where);
  const pillars: TemperPillarDef[] = each(source['pillars'], `${where}.pillars`, temperPillar);
  if (pillars.length !== TEMPER_PILLARS.length || new Set<string>(pillars.map((pillar: TemperPillarDef): string => pillar.id)).size !== TEMPER_PILLARS.length) {
    throw new ContentError(`${where}.pillars`, 'expected each temper pillar once');
  }
  return { maxMarks, marksPerDepth, marksPerClear, pillarMax, pillars };
}

function family(value: unknown, where: string): RunFamily {
  const source: Fields = fields(value, where);
  return { id: text(source, 'id', where), name: text(source, 'name', where), monsters: textList(source, 'monsters', where) };
}

function depthLaw(value: unknown, where: string): DepthLaw {
  const source: Fields = fields(value, where);
  return {
    id: text(source, 'id', where),
    from: wholePositive(source, 'from', where),
    name: text(source, 'name', where),
    text: text(source, 'text', where),
    shape: shape(source['shape'], `${where}.shape`),
    reward: reward(source['reward'], `${where}.reward`),
    leaderItems: wholePositive(source, 'leaderItems', where),
  };
}

function bannerPay(value: unknown, where: string): BannerPay {
  const source: Fields = fields(value, where);
  return { power: text(source, 'power', where), gold: nonNegative(source, 'gold', where), leaderItems: whole(source, 'leaderItems', where) };
}

function wardenKind(value: unknown, where: string): WardenKind {
  const source: Fields = fields(value, where);
  const big: Fields = fields(source['big'], `${where}.big`);
  const attacks: string[] = textList(source, 'attacks', where);
  if (attacks.length === 0) throw new ContentError(`${where}.attacks`, 'expected at least one attack');
  return {
    id: text(source, 'id', where),
    name: text(source, 'name', where),
    text: text(source, 'text', where),
    affinity: bossAffinity(source['affinity'], `${where}.affinity`),
    attacks,
    every: positive(source, 'every', where),
    big: { skill: text(big, 'skill', `${where}.big`), below: share(big, 'below', `${where}.big`) },
    without: textList(source, 'without', where),
  };
}

function forgeTarget(value: unknown, where: string): ForgeTarget {
  const source: Fields = fields(value, where);
  return { slot: choice(source, 'slot', ITEM_SLOTS, where), stat: choice(source, 'stat', ITEM_STATS, where) };
}

function forgeRules(value: unknown, where: string): ForgeDef {
  const source: Fields = fields(value, where);
  const targets: ForgeTarget[] = each(source['targets'], where, forgeTarget);
  const attacks: string[] = textList(source, 'attacks', where);
  if (targets.length === 0 || attacks.length === 0) throw new ContentError(where, 'expected forge targets and attacks');
  return {
    targets,
    attacks,
    condition: text(source, 'condition', where),
    flag: text(source, 'flag', where),
    value: text(source, 'value', where),
    rarity: text(source, 'rarity', where),
    clock: text(source, 'clock', where),
    interval: positive(source, 'interval', where),
    finalInterval: positive(source, 'finalInterval', where),
    clockLife: positive(source, 'clockLife', where),
    clockDamage: positive(source, 'clockDamage', where),
    wardenLife: positive(source, 'wardenLife', where),
    finalLife: positive(source, 'finalLife', where),
    goldPerClock: positive(source, 'goldPerClock', where),
    guarantee: wholePositive(source, 'guarantee', where),
  };
}

export function runTable(value: unknown, where: string): RunTableDef {
  const source: Fields = fields(value, where);
  return {
    forge: forgeRules(source['forge'], `${where}.forge`),
    minLevel: wholePositive(source, 'minLevel', where),
    levels: textList(source, 'levels', where),
    pins: wholePositive(source, 'pins', where),
    depths: depths(source['depths'], `${where}.depths`),
    temper: temper(source['temper'], `${where}.temper`),
    pricing: pricing(source['pricing'], `${where}.pricing`),
    conditions: each(source['conditions'], `${where}.conditions`, condition),
    laws: source['laws'] === undefined ? [] : each(source['laws'], `${where}.laws`, depthLaw),
    apart: source['apart'] === undefined ? [] : each(source['apart'], `${where}.apart`, modPair),
    vows: vowTiers(source['vows'], `${where}.vows`),
    banners: source['banners'] === undefined ? [] : each(source['banners'], `${where}.banners`, bannerPay),
    companions: companions(source['companions'], `${where}.companions`),
    wardens: source['wardens'] === undefined ? [] : each(source['wardens'], `${where}.wardens`, wardenKind),
    ...(source['stair'] === undefined ? {} : { stair: stairRules(source['stair'], `${where}.stair`) }),
    families: source['families'] === undefined ? [] : each(source['families'], `${where}.families`, family),
    familyLeast: positive(source, 'familyLeast', where),
  };
}

function levelProblems(content: Content, id: string, need: (ok: boolean, problem: string) => void): void {
  const zone: ZoneDef | undefined = content.zones.get(id);
  need(zone !== undefined, `run table names unknown level ${id}`);
  if (zone === undefined) return;
  need(zone.kind === 'wild' && zone.packs.length > 0, `run table level ${id} has no packs to shape`);
  need(zone.waypoint !== null, `run table level ${id} has no waypoint to set out to`);
}

function modProblems(content: Content, owner: string, id: string, need: (ok: boolean, problem: string) => void): void {
  const mod: MonsterModDef | undefined = content.monsterMods.get(id);
  need(mod !== undefined, `${owner} names unknown modifier ${id}`);
  if (mod !== undefined) need(mod.summon === null, `${owner} puts ${id} on every pack, but it summons from outside the level`);
}

function shapeProblems(content: Content, owner: string, given: RunShape, need: (ok: boolean, problem: string) => void): void {
  for (const mod of given.mods) modProblems(content, owner, mod, need);
  if (given.rise === null) return;
  const raised: MonsterDef | undefined = content.monsters.get(given.rise.monster);
  need(raised !== undefined && raised.boss === null && raised.summon === null, `${owner} raises ${given.rise.monster}, which is not a plain monster`);
  need(given.rise.chance > 0, `${owner} raises the slain with no chance`);
}

function lawProblems(content: Content, need: (ok: boolean, problem: string) => void): void {
  const laws: readonly DepthLaw[] = content.runTable.laws ?? [];
  need(new Set<string>(laws.map((law: DepthLaw): string => law.id)).size === laws.length, 'run table lists a depth law twice');
  laws.forEach((law: DepthLaw, index: number): void => {
    const owner: string = `depth law ${law.id}`;
    const before: DepthLaw | undefined = laws[index - 1];
    shapeProblems(content, owner, law.shape, need);
    need(law.from <= content.runTable.depths.max, `${owner} starts below the last depth`);
    need(before === undefined || (law.from > before.from && law.reward.items > before.reward.items && law.leaderItems >= before.leaderItems), `${owner} must start deeper and pay more than the law before it`);
    need(law.leaderItems <= RUN_LAWS.leaderItems, `${owner} lets one leader drop more items at once than the game holds loot tickets for`);
    need(law.reward.rarity === 0, `${owner} may not lift rarity, which the server checks against the depth and the pins alone`);
    need(!law.shape.fill && law.shape.lean === 0, `${owner} may not fill the level or lean its drops`);
  });
}

function bannerProblems(content: Content, need: (ok: boolean, problem: string) => void): void {
  const banners: readonly BannerPay[] = content.runTable.banners ?? [];
  need(new Set<string>(banners.map((banner: BannerPay): string => banner.power)).size === banners.length, 'run table lists a banner power twice');
  for (const banner of banners) {
    const owner: string = `banner ${banner.power}`;
    modProblems(content, owner, banner.power, need);
    need((banner.leaderItems > 0) !== (banner.gold > 0), `${owner} must pay items or gold, not both`);
    need(FORK_POWERS.some((power: string): boolean => power === banner.power), `${owner} pays for a power no fork offers`);
  }
  const deepest: number = Math.max(0, ...(content.runTable.laws ?? []).map((law: DepthLaw): number => law.leaderItems));
  const most: number = banners.reduce((total: number, banner: BannerPay): number => total + banner.leaderItems, deepest);
  need(most <= RUN_LAWS.withBanners, `the laws and red banners together let one leader drop ${most} more items, over the ${RUN_LAWS.withBanners} the game holds loot tickets for`);
}

function wardenProblems(content: Content, need: (ok: boolean, problem: string) => void): void {
  const kinds: readonly WardenKind[] = content.runTable.wardens ?? [];
  need(new Set<string>(kinds.map((kind: WardenKind): string => kind.id)).size === kinds.length, 'run table lists a warden kind twice');
  for (const kind of kinds) {
    for (const id of [...kind.attacks, kind.big.skill]) {
      const skill: SkillDef | undefined = content.skills.get(id);
      need(skill !== undefined && skill.windup > 0, `warden ${kind.id} uses ${id}, which is not a skill with a warning`);
    }
    for (const mod of content.monsterMods.values()) {
      const type: string | null = mod.element?.type ?? null;
      need(type === null || kind.without.includes(mod.id) || (type !== kind.affinity.resists && type !== kind.affinity.weakTo), `warden ${kind.id} may roll ${mod.id}, which changes what its own affinity promises`);
    }
    for (const id of kind.without) need(content.monsterMods.has(id), `warden ${kind.id} goes without ${id}, which is not a monster mod`);
  }
}

export function runTableProblems(content: Content): string[] {
  const problems: string[] = [];
  const need = (ok: boolean, problem: string): void => {
    if (!ok) problems.push(problem);
  };
  const table: RunTableDef = content.runTable;
  need(table.minLevel <= content.player.xp.maxLevel, `run table minLevel ${table.minLevel} exceeds player maxLevel ${content.player.xp.maxLevel}`);
  need(Number.isInteger(table.depths.levelStep), 'run table depths.levelStep must be a whole number');
  need(table.temper.marksPerDepth + table.temper.marksPerClear > 0, 'run table temper awards no marks');
  for (const id of table.levels) levelProblems(content, id, need);
  need(new Set<string>(table.levels).size === table.levels.length, 'run table lists a level twice');
  need(table.pricing.steps.length >= table.pins, `run table allows ${table.pins} pins but prices only ${table.pricing.steps.length}`);
  const unleaned: readonly string[] = table.levels.filter((level: string): boolean => leanOf(content, level) === null);
  const forge: ForgeDef = table.forge;
  need(table.conditions.some((entry: RunCondition): boolean => entry.id === forge.condition), 'missing forge condition');
  need(content.monsters.get(forge.clock)?.behaviour.type === 'fixed', 'the forge needs a stationary clock');
  need(forge.attacks.every((id: string): boolean => content.skills.get(id)?.delivery.type === 'area'), 'invalid clock beam');
  need(content.rarities.some((entry): boolean => entry.id === forge.rarity && !entry.powers), 'invalid forge rarity');
  for (const target of forge.targets) need([...content.affixes.values()].some((line): boolean => line.slots.includes(target.slot) && line.stat === target.stat), 'invalid forge target');
  lawProblems(content, need);
  apartProblems(content, need);
  problems.push(...vowProblems(content));
  bannerProblems(content, need);
  companionProblems(content, need);
  wardenProblems(content, need);
  stairProblems(content, need);
  const seen: Set<string> = new Set<string>();
  for (const entry of table.conditions) {
    const owner: string = `run condition ${entry.id}`;
    need(!seen.has(entry.id), `${owner} is listed twice`);
    seen.add(entry.id);
    shapeProblems(content, owner, entry.shape, need);
    need(entry.shape.fill === (entry.pick !== 'none'), `${owner} fills the level exactly when the player picks a monster or a family`);
    if (entry.pick === 'family') need(table.families.length > 0, `${owner} picks a family, but the run table lists none`);
    const total: number = entry.reward.xp + entry.reward.gold + entry.reward.items + entry.reward.rarity;
    need(total > 0 || entry.shape.lean > 0, `${owner} adds no reward and no lean`);
    if (entry.shape.lean > 0) problems.push(...unleaned.map((level: string): string => `${owner} leans drops, but run table level ${level} has no drop lean`));
    for (const other of entry.excludes) need(other !== entry.id && table.conditions.some((known: RunCondition): boolean => known.id === other), `${owner} excludes ${other}, which is not another run condition`);
  }
  const families: Set<string> = new Set<string>();
  for (const entry of table.families) {
    const owner: string = `run family ${entry.id}`;
    need(!families.has(entry.id), `${owner} is listed twice`);
    families.add(entry.id);
    need(entry.monsters.length >= table.familyLeast, `${owner} has fewer than ${table.familyLeast} monsters`);
    for (const id of entry.monsters) {
      const monster: MonsterDef | undefined = content.monsters.get(id);
      need(monster !== undefined && monster.boss === null && monster.rank === null && monster.summon === null, `${owner} names ${id}, which is not a plain monster`);
    }
  }
  return problems;
}
