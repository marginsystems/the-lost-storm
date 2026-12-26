import type { Fields } from './read.ts';
import { choice, colour, ContentError, each, fields, flag, fraction, nonNegative, nullableText, numeric, positive, text, textList } from './read.ts';
import type { FollowUp } from './minion-types.ts';
import type { AlarmDef, BodyCrust, DormantDef, FieldDelivery, GuardDef, MarkDelivery, MonsterElement, MonsterModDef, MonsterPoise, MonsterTrail, ReviveDelivery, ReviveKind, SkillCommit, SkillEchoing, SkillFlare, SkillLeap, SkillTrail, SummonDef, TrailFrom } from './combat-types.ts';
import { REVIVE_KINDS, TRAIL_FROM } from './combat-types.ts';
import type { MonsterRank } from './rank-types.ts';
import { bodyCrust } from './parse-crust.ts';
import type { BossPhase, Content, DamageType, MonsterDef, SkillDamage, SkillDef, SkillElement } from './types.ts';
import { DAMAGE_TYPES, RESISTED_TYPES, SKILL_ELEMENTS } from './types.ts';

const STEADY: MonsterPoise = { knockback: 1, stagger: 1, resolve: 0 };

function optional<T>(value: unknown, where: string, read: (source: Fields, where: string) => T): T | null {
  if (value === undefined || value === null) return null;
  return read(fields(value, where), where);
}

function zeroOrMore(source: Fields, key: string, where: string): number {
  if (source[key] === undefined) return 0;
  const value: number = numeric(source, key, where);
  if (value < 0) throw new ContentError(`${where}.${key}`, 'expected zero or more');
  return value;
}

function share(source: Fields, key: string, where: string): number {
  const value: number = numeric(source, key, where);
  if (value < 0 || value > 1) throw new ContentError(`${where}.${key}`, 'expected a number from 0 to 1');
  return value;
}

export function markDelivery(source: Fields, where: string): MarkDelivery {
  const count: number = source['count'] === undefined ? 1 : positive(source, 'count', where);
  if (!Number.isInteger(count)) throw new ContentError(`${where}.count`, 'expected a whole number');
  const spacing: number = source['spacing'] === undefined ? 0 : zeroOrMore(source, 'spacing', where);
  if (count > 1 && spacing === 0) throw new ContentError(`${where}.spacing`, 'a row of marks needs a spacing');
  const step: number = source['step'] === undefined ? 0 : zeroOrMore(source, 'step', where);
  return { type: 'mark', range: zeroOrMore(source, 'range', where), radius: positive(source, 'radius', where), delay: positive(source, 'delay', where), count, spacing, step };
}

function leap(source: Fields, where: string): SkillLeap {
  return { distance: positive(source, 'distance', where), stopShort: zeroOrMore(source, 'stopShort', where), airTime: positive(source, 'airTime', where), lane: source['lane'] === undefined ? false : flag(source, 'lane', where) };
}

export function reviveDelivery(source: Fields, where: string): ReviveDelivery {
  const count: number = positive(source, 'count', where);
  if (!Number.isInteger(count)) throw new ContentError(`${where}.count`, 'expected a whole number');
  const lifeShare: number = share(source, 'lifeShare', where);
  if (lifeShare === 0) throw new ContentError(`${where}.lifeShare`, 'a raised body needs some life');
  const raises: ReviveKind = source['raises'] === undefined ? 'kin' : choice(source, 'raises', REVIVE_KINDS, where);
  const cost: number = source['cost'] === undefined ? 0 : share(source, 'cost', where);
  if (cost * count >= 1) throw new ContentError(`${where}.cost`, 'raising the whole count must leave the caster some life');
  return { type: 'revive', range: positive(source, 'range', where), count, lifeShare, raises, cost };
}

export function fieldDelivery(source: Fields, where: string): FieldDelivery {
  return { type: 'field', range: zeroOrMore(source, 'range', where), radius: positive(source, 'radius', where), duration: positive(source, 'duration', where), slow: share(source, 'slow', where) };
}

function followUp(value: unknown, where: string): FollowUp {
  const source: Fields = fields(value, where);
  return { delay: positive(source, 'delay', where), share: share(source, 'share', where) };
}

function commit(source: Fields, where: string): SkillCommit {
  return { at: share(source, 'at', where), breakStagger: positive(source, 'breakStagger', where) };
}

export interface SkillHarm {
  readonly damage: SkillDamage;
  readonly element: SkillElement;
  readonly lifeStrike: number;
}

export function skillHarm(source: Fields, where: string): SkillHarm {
  const damage: Fields = fields(source['damage'], `${where}.damage`);
  const type: DamageType = damage['type'] === undefined ? 'physical' : choice(damage, 'type', DAMAGE_TYPES, `${where}.damage`);
  const growth = damageGrowth(damage, where);
  const rates = attackRates(damage, where + '.damage');
  if (growth.shortfall?.channelDps !== undefined && fields(source['press'], where + '.press')['type'] !== 'channel') throw new ContentError(where, 'a channel damage target requires a channel');
  return {
    damage: { ...growth, ...rates, type, weaponPercent: numeric(damage, 'weaponPercent', where), flatMin: numeric(damage, 'flatMin', where), flatMax: numeric(damage, 'flatMax', where) },
    element: source['element'] === undefined ? type : choice(source, 'element', SKILL_ELEMENTS, where),
    lifeStrike: source['lifeStrike'] === undefined ? 0 : fraction(source, 'lifeStrike', where),
  };
}

export interface SkillMotion extends SkillEchoing {
  readonly leap: SkillLeap | null;
  readonly root: number;
  readonly hold: number;
  readonly stun: number;
  readonly lifeOnHit: number;
  readonly leech: number;
  readonly commit: SkillCommit | null;
  readonly leaves: string | null;
  readonly trail: SkillTrail | null;
  readonly flare: SkillFlare | null;
}

export function skillMotion(source: Fields, where: string): SkillMotion {
  return {
    leap: optional(source['leap'], `${where}.leap`, leap),
    root: zeroOrMore(source, 'root', where),
    hold: zeroOrMore(source, 'hold', where),
    stun: zeroOrMore(source, 'stun', where),
    echo: zeroOrMore(source, 'echo', where),
    echoTurn: source['echoTurn'] === undefined ? 0 : numeric(source, 'echoTurn', where),
    echoShare: source['echoShare'] === undefined ? 1 : share(source, 'echoShare', where),
    followUps: source['followUps'] === undefined ? [] : each(source['followUps'], `${where}.followUps`, followUp),
    lifeOnHit: zeroOrMore(source, 'lifeOnHit', where),
    leech: source['leech'] === undefined ? 0 : share(source, 'leech', where),
    commit: optional(source['commit'], `${where}.commit`, commit),
    leaves: source['leaves'] === undefined ? null : text(source, 'leaves', where),
    trail: optional(source['trail'], `${where}.trail`, skillTrail),
    flare: optional(source['flare'], `${where}.flare`, skillFlare),
  };
}

function dormant(source: Fields, where: string): DormantDef {
  return { noiseRadius: positive(source, 'noiseRadius', where) };
}

function alarm(source: Fields, where: string): AlarmDef {
  return { reach: positive(source, 'reach', where), cry: positive(source, 'cry', where) };
}

function poise(source: Fields, where: string): MonsterPoise {
  return { knockback: share(source, 'knockback', where), stagger: share(source, 'stagger', where), resolve: zeroOrMore(source, 'resolve', where) };
}

const FULL_TURN_DEGREES: number = 360;

function arc(source: Fields, where: string): number {
  const value: number = positive(source, 'arcDegrees', where);
  if (value > FULL_TURN_DEGREES) throw new ContentError(`${where}.arcDegrees`, `expected at most ${FULL_TURN_DEGREES}`);
  return value;
}

function guard(source: Fields, where: string): GuardDef {
  return { arcDegrees: arc(source, where), damageTaken: share(source, 'damageTaken', where), breakStagger: positive(source, 'breakStagger', where), breakTime: positive(source, 'breakTime', where) };
}

function summon(source: Fields, where: string): SummonDef {
  const count: number = positive(source, 'count', where);
  const limit: number = positive(source, 'limit', where);
  if (!Number.isInteger(count) || !Number.isInteger(limit)) throw new ContentError(where, 'count and limit must be whole numbers');
  return { monster: nullableText(source, 'monster', where), count, cooldown: positive(source, 'cooldown', where), limit };
}

function element(source: Fields, where: string): MonsterElement {
  return { type: choice(source, 'type', RESISTED_TYPES, where), share: share(source, 'share', where), resist: share(source, 'resist', where) };
}

function skillTrail(source: Fields, where: string): SkillTrail {
  const limit: number = positive(source, 'limit', where);
  if (!Number.isInteger(limit)) throw new ContentError(`${where}.limit`, 'expected a whole number');
  const from: TrailFrom = source['from'] === undefined ? 'feet' : choice(source, 'from', TRAIL_FROM, where);
  const stopAtLimit: boolean = source['stopAtLimit'] === undefined ? false : flag(source, 'stopAtLimit', where);
  if (stopAtLimit && from !== 'aim') throw new ContentError(`${where}.stopAtLimit`, 'expected a drawn trail');
  const aimed: boolean = from === 'aim' || from === 'across';
  return { skill: text(source, 'skill', where), every: positive(source, 'every', where), limit, stopAtLimit, from, range: aimed ? positive(source, 'range', where) : 0, span: from === 'across' ? positive(source, 'span', where) : 0 };
}

function skillFlare(source: Fields, where: string): SkillFlare {
  return { areas: text(source, 'areas', where), burst: text(source, 'burst', where) };
}

function trail(source: Fields, where: string): MonsterTrail {
  const limit: number = positive(source, 'limit', where);
  if (!Number.isInteger(limit)) throw new ContentError(`${where}.limit`, 'expected a whole number');
  return { skill: text(source, 'skill', where), every: positive(source, 'every', where), limit, retreatOnly: source['retreatOnly'] === undefined ? false : flag(source, 'retreatOnly', where) };
}

export interface MonsterTraits {
  readonly poise: MonsterPoise;
  readonly guard: GuardDef | null;
  readonly deathSkill: string | null;
  readonly summon: SummonDef | null;
  readonly mods: readonly string[];
  readonly faction: string;
  readonly dormant: DormantDef | null;
  readonly alarm: AlarmDef | null;
  readonly support: string | null;
  readonly barks: readonly string[];
  readonly regen: number;
  readonly element: MonsterElement | null;
  readonly trail: MonsterTrail | null;
  readonly rank: MonsterRank | null;
  readonly heatproof: boolean;
  readonly crust: BodyCrust | null;
  readonly shed: number;
  readonly innerColor?: string;
}

export function monsterTraits(source: Fields, where: string): MonsterTraits {
  return {
    poise: optional(source['poise'], `${where}.poise`, poise) ?? STEADY,
    guard: optional(source['guard'], `${where}.guard`, guard),
    deathSkill: nullableText(source, 'deathSkill', where),
    summon: optional(source['summon'], `${where}.summon`, summon),
    mods: [],
    faction: text(source, 'faction', where),
    dormant: optional(source['dormant'], `${where}.dormant`, dormant),
    alarm: optional(source['alarm'], `${where}.alarm`, alarm),
    support: nullableText(source, 'support', where),
    barks: source['barks'] === undefined ? [] : textList(source, 'barks', where),
    regen: zeroOrMore(source, 'regen', where),
    element: optional(source['element'], `${where}.element`, element),
    trail: optional(source['trail'], `${where}.trail`, trail),
    rank: null,
    heatproof: source['heatproof'] === undefined ? false : flag(source, 'heatproof', where),
    crust: source['crust'] === undefined || source['crust'] === null ? null : bodyCrust(source['crust'], `${where}.crust`),
    shed: zeroOrMore(source, 'shed', where),
    ...(source['innerColor'] === undefined ? {} : { innerColor: colour(source, 'innerColor', where) }),
  };
}

export function packMods(source: Fields, where: string): string[] {
  return source['mods'] === undefined ? [] : textList(source, 'mods', where);
}

export function monsterMod(value: unknown, where: string): MonsterModDef {
  const source: Fields = fields(value, where);
  return {
    id: text(source, 'id', where),
    prefix: text(source, 'prefix', where),
    lifeScale: positive(source, 'lifeScale', where),
    damageScale: positive(source, 'damageScale', where),
    speedScale: positive(source, 'speedScale', where),
    sizeScale: positive(source, 'sizeScale', where),
    xpScale: positive(source, 'xpScale', where),
    lootScale: positive(source, 'lootScale', where),
    color: text(source, 'color', where),
    deathSkill: nullableText(source, 'deathSkill', where),
    summon: optional(source['summon'], `${where}.summon`, summon),
    staggerScale: source['staggerScale'] === undefined ? 1 : positive(source, 'staggerScale', where),
    knockbackScale: source['knockbackScale'] === undefined ? 1 : positive(source, 'knockbackScale', where),
    regen: zeroOrMore(source, 'regen', where),
    guard: optional(source['guard'], `${where}.guard`, guard),
    element: optional(source['element'], `${where}.element`, element),
    trail: optional(source['trail'], `${where}.trail`, trail),
    line: text(source, 'line', where),
  };
}

function blasts(content: Content, holder: string, skillId: string | null, need: (ok: boolean, problem: string) => void): void {
  if (skillId === null) return;
  const used: SkillDef | undefined = content.skills.get(skillId);
  need(used !== undefined, `${holder} bursts with unknown skill ${skillId}`);
  if (used !== undefined) need(used.delivery.type === 'mark', `${holder} bursts with skill ${skillId}, which is not a mark on the ground`);
}

function trails(content: Content, holder: string, left: MonsterTrail | null, need: (ok: boolean, problem: string) => void): void {
  if (left === null) return;
  const used: SkillDef | undefined = content.skills.get(left.skill);
  need(used !== undefined, `${holder} leaves a trail of unknown skill ${left.skill}`);
  if (used !== undefined) need(used.delivery.type === 'area' && used.delivery.anchor === 'ground', `${holder} leaves a trail of ${left.skill}, which is not a lasting area on the ground`);
}

function summons(content: Content, holder: string, called: SummonDef | null, need: (ok: boolean, problem: string) => void): void {
  if (called === null || called.monster === null) return;
  const def: MonsterDef | undefined = content.monsters.get(called.monster);
  need(def !== undefined, `${holder} summons unknown monster ${called.monster}`);
  if (def !== undefined) need(def.boss === null && def.summon === null, `${holder} summons ${called.monster}, which is a boss or a summoner itself`);
}

export function combatProblems(content: Content): string[] {
  const problems: string[] = [];
  const need = (ok: boolean, problem: string): void => {
    if (!ok) problems.push(problem);
  };
  for (const def of content.monsters.values()) {
    need(def.boss === null || def.guard === null, `boss ${def.id} cannot have a guard; bosses are never staggered`);
    blasts(content, `monster ${def.id}`, def.deathSkill, need);
    summons(content, `monster ${def.id}`, def.summon, need);
    trails(content, `monster ${def.id}`, def.trail, need);
    for (const support of [def.support, ...(def.boss?.phases ?? []).map((phase: BossPhase): string | null => phase.support)]) {
      if (support === null) continue;
      const helper: SkillDef | undefined = content.skills.get(support);
      need(helper !== undefined, `monster ${def.id} supports with unknown skill ${support}`);
      if (helper !== undefined) need(helper.delivery.type === 'revive' || (helper.delivery.type === 'nova' && helper.delivery.side === 'allies' && helper.mend !== null), `monster ${def.id} supports with skill ${support}, which neither raises nor mends allies`);
    }
    need(def.dormant === null || def.boss === null, `boss ${def.id} cannot be dormant`);
    need(def.alarm === null || def.boss === null, `boss ${def.id} cannot raise an alarm`);
    const used: SkillDef | undefined = content.skills.get(def.skill);
    if (used !== undefined) need(used.delivery.type !== 'revive', `monster ${def.id} attacks with ${def.skill}, which only raises the fallen`);
    if (def.behaviour.type === 'stalker' && used !== undefined) need(used.engageRange > def.behaviour.orbitRange, `monster ${def.id} circles at ${def.behaviour.orbitRange}, outside the reach of its skill ${def.skill}`);
    if (def.behaviour.type === 'ambush' && used !== undefined) need(used.engageRange >= def.behaviour.spring, `monster ${def.id} springs from ${def.behaviour.spring}, beyond the reach of its skill ${def.skill}`);
  }
  for (const ground of content.surfaces.values()) {
    if (ground.heat === null) continue;
    const scorch: SkillDef | undefined = content.skills.get(ground.heat.skill);
    need(scorch !== undefined, `surface ${ground.id} burns with unknown skill ${ground.heat.skill}`);
    if (scorch !== undefined) need(scorch.burn !== null, `surface ${ground.id} burns with skill ${ground.heat.skill}, which sets nothing alight`);
  }
  for (const mod of content.monsterMods.values()) {
    blasts(content, `monster mod ${mod.id}`, mod.deathSkill, need);
    summons(content, `monster mod ${mod.id}`, mod.summon, need);
    trails(content, `monster mod ${mod.id}`, mod.trail, need);
    need(mod.guard === null || mod.guard.breakStagger > 0, `monster mod ${mod.id} grants a guard nothing can break`);
  }
  for (const zoneDef of content.zones.values()) {
    for (const packDef of zoneDef.packs) {
      for (const member of packDef.members) {
        for (const mod of member.mods) need(content.monsterMods.has(mod), `zone ${zoneDef.id} pack gives ${member.monster} unknown mod ${mod}`);
        const given: MonsterModDef[] = member.mods.flatMap((mod: string): MonsterModDef[] => {
          const found: MonsterModDef | undefined = content.monsterMods.get(mod);
          return found === undefined ? [] : [found];
        });
        need(given.filter((mod: MonsterModDef): boolean => mod.deathSkill !== null).length <= 1, `zone ${zoneDef.id} pack gives ${member.monster} more than one mod with a death burst`);
        need(given.filter((mod: MonsterModDef): boolean => mod.summon !== null).length <= 1, `zone ${zoneDef.id} pack gives ${member.monster} more than one mod that summons`);
      }
    }
  }
  for (const used of content.skills.values()) {
    if (used.leap !== null) need(used.delivery.type === 'arc' || used.delivery.type === 'nova', `skill ${used.id} leaps, so it must land with an arc or a nova`);
    if (used.leap !== null) need(used.leap.airTime <= used.windup, `skill ${used.id} is in the air longer than its windup`);
    if (used.echo > 0) need(used.delivery.type !== 'dash' && used.delivery.type !== 'revive', `skill ${used.id} echoes, but a ${used.delivery.type} cannot be replayed`);
    if (used.leaves !== null) {
      const left: SkillDef | undefined = content.skills.get(used.leaves);
      need(left !== undefined, `skill ${used.id} leaves unknown skill ${used.leaves}`);
      if (left !== undefined) need(left.delivery.type === 'area' && left.leaves === null, `skill ${used.id} leaves ${used.leaves}, which is not a lasting area that leaves nothing itself`);
    }
    if (used.trail !== null) {
      const left: SkillDef | undefined = content.skills.get(used.trail.skill);
      if (used.trail.from === 'across') need(used.press === null, `skill ${used.id} lays ${used.trail.skill} across its aim, which is one press, not a held one`);
      else need(used.press?.type === 'channel' || used.press?.type === 'travel', `skill ${used.id} leaves a trail, but only a held channel or travel skill lays one`);
      need(left !== undefined, `skill ${used.id} leaves a trail of unknown skill ${used.trail.skill}`);
      if (left !== undefined) need(left.delivery.type === 'area' && left.delivery.anchor === 'ground' && left.leaves === null && left.trail === null, `skill ${used.id} leaves a trail of ${used.trail.skill}, which is not a lasting area on the ground that leaves nothing itself`);
      if (left !== undefined && used.trail.from !== 'feet') need(left.delivery.type === 'area' && left.delivery.length > 0, `skill ${used.id} draws a trail of ${used.trail.skill} where it aims, which is not a lane`);
    }
    if (used.flare !== null) {
      const areas: SkillDef | undefined = content.skills.get(used.flare.areas);
      const burst: SkillDef | undefined = content.skills.get(used.flare.burst);
      need(areas !== undefined && areas.delivery.type === 'area', `skill ${used.id} flares ${used.flare.areas}, which is not a lasting area`);
      need(burst !== undefined && burst.delivery.type === 'nova', `skill ${used.id} flares with ${used.flare.burst}, which is not a nova`);
    }
    if (used.delivery.type === 'area' && used.delivery.slam !== null) need(content.skills.has(used.delivery.slam), `skill ${used.id} slams with unknown skill ${used.delivery.slam}`);
    if (used.delivery.type === 'area' && used.delivery.hold !== undefined) {
      need(used.press?.type === 'channel', `skill ${used.id} holds its area open, so it must be channelled`);
      const release: string | null = used.delivery.hold.release;
      const burst: SkillDef | undefined = release === null ? undefined : content.skills.get(release);
      if (release !== null) need(burst !== undefined && burst.delivery.type === 'nova', `skill ${used.id} releases with ${release}, which is not a nova`);
    }
    if (used.delivery.type === 'area' && used.delivery.kindle !== undefined) {
      const burst: SkillDef | undefined = content.skills.get(used.delivery.kindle.burst);
      need(burst !== undefined && burst.delivery.type === 'nova', `skill ${used.id} kindles with ${used.delivery.kindle.burst}, which is not a nova`);
    }
  }
  return problems;
}

function powerCount(rule: Fields, where: string): number {
  const count: number = positive(rule, 'fullAtPowers', where);
  if (!Number.isSafeInteger(count)) throw new ContentError(where + '.fullAtPowers', 'expected a whole number of powers');
  return count;
}

function partialShare(rule: Fields, key: string, where: string): number {
  const value: number = fraction(rule, key, where);
  if (value === 1) throw new ContentError(where + '.' + key, 'expected a fraction strictly between zero and one');
  return value;
}

function attackRates(damage: Fields, where: string): Pick<SkillDamage, 'dpsSupport' | 'dpsFalloff'> {
  const low: string = where + '.dpsSupport';
  const high: string = where + '.dpsFalloff';
  const support = damage['dpsSupport'] === undefined ? null : fields(damage['dpsSupport'], low);
  const falloff = damage['dpsFalloff'] === undefined ? null : fields(damage['dpsFalloff'], high);
  const combined = falloff?.['withHitCasts'] === undefined ? null : fields(falloff['withHitCasts'], high + '.withHitCasts');
  const early = falloff?.['early'] === undefined ? null : fields(falloff['early'], high + '.early');
  const start = early === null ? null : { level: positive(early, 'level', high + '.early'), threshold: positive(early, 'threshold', high + '.early') };
  if (falloff !== null && start !== null && (start.level >= positive(falloff, 'baseLevel', high) || start.threshold > positive(falloff, 'threshold', high))) {
    throw new ContentError(high + '.early', 'expected an earlier level and a nondecreasing threshold');
  }
  return {
    ...(support === null ? {} : { dpsSupport: {
      startLevel: positive(support, 'startLevel', low),
      perLevel: positive(support, 'perLevel', low),
      limit: positive(support, 'limit', low),
      share: partialShare(support, 'share', low),
      fullAtPowers: powerCount(support, low),
    } }),
    ...(falloff === null ? {} : { dpsFalloff: {
      ...(start === null ? {} : { early: start }),
      baseLevel: positive(falloff, 'baseLevel', high),
      threshold: positive(falloff, 'threshold', high),
      exponent: positive(falloff, 'exponent', high),
      retained: partialShare(falloff, 'retained', high),
      ...(combined === null ? {} : { withHitCasts: {
        threshold: positive(combined, 'threshold', high + '.withHitCasts'),
        exponent: positive(combined, 'exponent', high + '.withHitCasts'),
      } }),
    } }),
  };
}

function damageGrowth(damage: Fields, where: string): Pick<SkillDamage, 'flatPerLevel' | 'fullGrowthLevel' | 'shortfall'> {
  const rule = damage['shortfall'] === undefined ? null : fields(damage['shortfall'], where + '.shortfall');
  const count = rule?.['fullAtPowers'] === undefined ? null : powerCount(rule, where + '.shortfall');
  const rate = rule?.['channelDps'] === undefined ? null : fields(rule['channelDps'], where + '.shortfall.channelDps');
  const bonus = rule === null ? {} : { shortfall: {
    startLevel: positive(rule, 'startLevel', where),
    perLevel: positive(rule, 'perLevel', where),
    limit: positive(rule, 'limit', where),
    share: fraction(rule, 'share', where),
    ...(count === null ? {} : { fullAtPowers: count }),
    ...(rate === null ? {} : { channelDps: {
      startLevel: positive(rate, 'startLevel', where + '.shortfall.channelDps'),
      perLevel: positive(rate, 'perLevel', where + '.shortfall.channelDps'),
      limit: positive(rate, 'limit', where + '.shortfall.channelDps'),
    } }),
  } };
  if (damage['flatPerLevel'] === undefined && damage['fullGrowthLevel'] === undefined) return bonus;
  const flatPerLevel: number = nonNegative(damage, 'flatPerLevel', where);
  return damage['fullGrowthLevel'] === undefined ? { ...bonus, flatPerLevel } : { ...bonus, flatPerLevel, fullGrowthLevel: positive(damage, 'fullGrowthLevel', where) };
}
