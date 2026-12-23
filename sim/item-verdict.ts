import { temperMods } from './world/run-temper.ts';
import type { TemperRanks } from './world/run-types.ts';
import { boonStatMods } from './boons.ts';
import type { ChartPath, Content, DamageType, ItemBaseDef, ItemSlot, ResistedType, SkillDef, SkillTreeNodeDef, StatBlock, StatId, StatMod, WeaponGroup } from './content/types.ts';
import { DAMAGE_TYPES, RESISTED_TYPES } from './content/types.ts';
import { isUnidentified } from './identify.ts';
import { baseOf, slotOf } from './items.ts';
import { familyReading, wornPowers, wornVariants } from './powers.ts';
import type { FamilyReading } from './powers.ts';
import { computeStats, damagePerSecond, damageTakenScale, effectiveAttackSpeed, resistanceOf, resolveSkillBar, skillCycle, uncappedStats } from './stats.ts';
import type { Threat, ThreatZone } from './threat.ts';
import { partOf, shareOf } from './threat.ts';
import { heldGroup, placeBound, placeLive, weaponGroup } from './weapons.ts';
import { key, t, tn } from './text/translate.ts';
import type { Equipment, ItemInstance, PlayerState } from './world/types.ts';

export const VERDICT = {
  even: 0.02,
  clear: 0.02,
  tradeBand: 0.25,
  fightSeconds: 10,
  sharpSpeed: 0.1,
  absent: 0.001,
  leastTaken: 0.005,
  move: 0.02,
} as const;

export const RESISTED_STATS: Readonly<Record<ResistedType, StatId>> = {
  storm: 'stormResist',
  frost: 'frostResist',
  fire: 'fireResist',
  shadow: 'shadowResist',
};

export const OUTSIDE_VERDICT: readonly StatId[] = ['goldFind'];


const RESISTED_WORDS: Readonly<Record<ResistedType, string>> = {
  storm: key('storm'),
  frost: key('frost'),
  fire: key('fire'),
  shadow: key('shadow'),
};

const STAT_WORDS: Readonly<Record<StatId, string>> = {
  maxLife: key('maximum life'),
  maxMana: key('maximum mana'),
  lifeRegen: key('life regeneration'),
  manaRegen: key('mana regeneration'),
  damageMin: key('minimum damage'),
  damageMax: key('maximum damage'),
  damagePercent: key('damage'),
  attackSpeed: key('attack speed'),
  critChance: key('critical strike chance'),
  critMultiplier: key('critical strike damage'),
  moveSpeed: key('movement speed'),
  armour: key('armour'),
  goldFind: key('gold found'),
  stormResist: key('storm resistance'),
  frostResist: key('frost resistance'),
  fireResist: key('fire resistance'),
  shadowResist: key('shadow resistance'),
};

export type VerdictKind = 'better' | 'worse' | 'trade' | 'same' | 'switch';

export interface Peak {
  readonly types: readonly ResistedType[];
  readonly zone: string;
  readonly ahead: boolean;
  readonly toughness: number;
}

export interface PowerGain {
  readonly name: string;
  readonly count: number;
  readonly of: number;
}

export interface SkillChange {
  readonly from: string;
  readonly to: string;
}

export interface WeaponSwitch {
  readonly needs: string;
  readonly path: string;
  readonly places: number;
  readonly becomes: readonly SkillChange[];
  readonly fresh: number;
}

export type Priority = 'balanced' | 'damage' | 'survival';

export interface SwapDetails {
  readonly hit: number;
  readonly lines: readonly string[];
}

export interface Verdict {
  readonly details?: SwapDetails;
  readonly kind: VerdictKind;
  readonly scored: VerdictKind;
  readonly power: number;
  readonly damage: number;
  readonly toughness: number;
  readonly here: number;
  readonly ahead: number | null;
  readonly speed: number;
  readonly move: number;
  readonly gained: PowerGain | null;
  readonly lost: string | null;
  readonly switched: WeaponSwitch | null;
  readonly against: readonly ResistedType[];
  readonly peaks: readonly Peak[];
  readonly absent: readonly ResistedType[];
  readonly looksAhead: boolean;
  readonly capped: readonly ResistedType[];
  readonly maxed: readonly StatId[];
}

export interface StatReading {
  readonly raw: StatBlock;
  readonly held: StatBlock;
}

export type VerdictSubject = Pick<PlayerState, 'level' | 'equipped' | 'allocated' | 'bar' | 'changes'> & { readonly temper?: TemperRanks; readonly attackSlot?: number; readonly flags?: Readonly<Record<string, string>> };

export interface Build {
  readonly attackSlot?: number;
  readonly level: number;
  readonly stats: StatBlock;
  readonly skills: readonly (SkillDef | null)[];
}

export interface Standing {
  readonly damage: number;
  readonly toughness: number;
  readonly lead: SkillDef | null;
}

function bonuses(content: Content, subject: VerdictSubject): StatMod[] {
  return [...boonStatMods(content, subject.flags), ...(subject.temper === undefined ? [] : temperMods(content.runTable.temper, subject.temper))];
}

export function buildOf(content: Content, subject: VerdictSubject, equipped: Equipment): Build {
  const held: string | null = heldGroup(content, equipped);
  const stats = computeStats(content, subject.level, equipped, subject.allocated, bonuses(content, subject), held);
  return {
    level: subject.level,
    ...(subject.attackSlot === undefined ? {} : { attackSlot: subject.attackSlot }),
    stats,
    skills: resolveSkillBar(content, subject.bar, subject.allocated, wornPowers(content, equipped), wornVariants(content, equipped), held, subject.changes, subject.level, stats),
  };
}

export function deals(skill: SkillDef): boolean {
  return skill.delivery.type !== 'dash' && (skill.damage.weaponPercent > 0 || skill.damage.flatMax > 0);
}

function manaGain(stats: StatBlock, skill: SkillDef): number {
  if (skill.momentum?.timedRegenLimit !== undefined && skill.press?.type === 'channel') return Math.min(stats.manaRegen, skill.momentum.timedRegenLimit) + skill.momentum.manaPerHit / skill.press.interval;
  return stats.manaRegen + (skill.momentum === null ? 0 : skill.momentum.manaPerHit / skillCycle(stats, skill));
}

export function fightDamage(stats: StatBlock, skill: SkillDef, fallback: number): number {
  const full: number = damagePerSecond(stats, skill);
  if (skill.manaCost <= 0) return full;
  const cycle: number = skill.momentum?.timedRegenLimit !== undefined && skill.press?.type === 'channel' ? skill.press.interval : skillCycle(stats, skill);
  const spend: number = skill.manaCost / cycle;
  const gain: number = manaGain(stats, skill);
  if (gain >= spend) return full;
  const dry: number = Math.min(VERDICT.fightSeconds, Math.max(0, stats.maxMana) / (spend - gain));
  const after: number = Math.max(full * (Math.max(0, gain) / spend), fallback);
  return (full * dry + after * (VERDICT.fightSeconds - dry)) / VERDICT.fightSeconds;
}

function lead(build: Build): { readonly skill: SkillDef | null; readonly damage: number } {
  const dealing: SkillDef[] = build.skills.filter((skill: SkillDef | null): skill is SkillDef => skill !== null && deals(skill));
  const free: number = dealing.filter((skill: SkillDef): boolean => skill.manaCost <= 0).reduce((best: number, skill: SkillDef): number => Math.max(best, damagePerSecond(build.stats, skill)), 0);
  const chosen: SkillDef | null = build.attackSlot === undefined ? null : build.skills[build.attackSlot] ?? null;
  if (chosen !== null && deals(chosen)) return { skill: chosen, damage: fightDamage(build.stats, chosen, free) };
  return dealing.reduce(
    (best: { readonly skill: SkillDef | null; readonly damage: number }, skill: SkillDef) => {
      const damage: number = fightDamage(build.stats, skill, free);
      return damage > best.damage ? { skill, damage } : best;
    },
    { skill: null, damage: 0 },
  );
}

export function takenScale(content: Content, stats: StatBlock, threat: Threat, level: number): number {
  const rules = content.player.resistance;
  const taken: number = threat.zones.reduce((sum: number, zone: ThreatZone): number => sum + zone.weight * DAMAGE_TYPES.reduce((inner: number, type: DamageType): number => inner + zone.mix[type] * damageTakenScale(stats, type, rules, zone.stormTier, zone.level ?? level), 0), 0);
  return Math.max(VERDICT.leastTaken, taken);
}

function lifeGain(stats: StatBlock, skill: SkillDef | null): number {
  if (skill === null) return 0;
  const perHit: number = skill.lifeOnHit + (skill.momentum === null ? 0 : skill.momentum.lifePerHit);
  return perHit / skillCycle(stats, skill);
}

export function effectiveLife(content: Content, stats: StatBlock, skill: SkillDef | null, threat: Threat, level: number): number {
  const pool: number = stats.maxLife + (stats.lifeRegen + lifeGain(stats, skill)) * VERDICT.fightSeconds;
  return Math.max(0, pool) / takenScale(content, stats, threat, level);
}

export function standingOf(content: Content, build: Build, threat: Threat): Standing {
  const best = lead(build);
  return { damage: best.damage, toughness: effectiveLife(content, build.stats, best.skill, threat, build.level), lead: best.skill };
}

function change(after: number, before: number): number {
  if (before <= 0) return after > 0 ? 1 : 0;
  return after / before - 1;
}

function withResistance(stats: StatBlock, from: StatBlock): StatBlock {
  const kept: StatBlock = { ...stats };
  for (const type of RESISTED_TYPES) kept[RESISTED_STATS[type]] = from[RESISTED_STATS[type]];
  return kept;
}

function kindOf(power: number, damage: number, toughness: number): VerdictKind {
  const traded: boolean = (damage > VERDICT.clear && toughness < -VERDICT.clear) || (damage < -VERDICT.clear && toughness > VERDICT.clear);
  const band: number = traded ? Math.max(VERDICT.even, VERDICT.tradeBand * Math.min(Math.abs(damage), Math.abs(toughness))) : VERDICT.even;
  if (traded && Math.abs(power) <= band) return 'trade';
  if (power > VERDICT.even) return 'better';
  if (power < -VERDICT.even) return 'worse';
  return 'same';
}

function lookedAhead(power: number, here: number, ahead: number | null, damage: number, toughness: number): VerdictKind {
  if (ahead !== null) {
    const upHere: boolean = here > VERDICT.even;
    const downHere: boolean = here < -VERDICT.even;
    const upAhead: boolean = ahead > VERDICT.even;
    const downAhead: boolean = ahead < -VERDICT.even;
    if ((downHere && upAhead) || (upHere && downAhead)) return 'trade';
    if (downHere && downAhead) return 'worse';
    if (upHere && upAhead) return 'better';
  }
  return kindOf(power, damage, toughness);
}

function lifeChange(content: Content, before: Build, after: Build, threat: Threat | null): number | null {
  if (threat === null) return null;
  return change(standingOf(content, after, threat).toughness, standingOf(content, before, threat).toughness);
}

function noGain(content: Content, before: Build, after: Build, threat: Threat, type: ResistedType): boolean {
  const rules = content.player.resistance;
  return threat.zones.every((zone: ThreatZone): boolean => zone.mix[type] < VERDICT.absent || resistanceOf(after.stats, type, rules, zone.stormTier) <= resistanceOf(before.stats, type, rules, zone.stormTier) + VERDICT.absent);
}

function only(zone: ThreatZone): Threat {
  return { zones: [{ ...zone, weight: 1 }] };
}

function peaksOf(content: Content, before: Build, after: Build, threat: Threat, types: readonly ResistedType[]): Peak[] {
  const peaks: Peak[] = [];
  for (const type of types) {
    const top: ThreatZone | undefined = threat.zones.toSorted((a: ThreatZone, b: ThreatZone): number => b.mix[type] - a.mix[type])[0];
    if (top === undefined) continue;
    const known: Peak | undefined = peaks.find((peak: Peak): boolean => peak.zone === top.name && peak.ahead === top.ahead);
    if (known === undefined) peaks.push({ types: [type], zone: top.name, ahead: top.ahead, toughness: lifeChange(content, before, after, only(top)) ?? 0 });
    else peaks[peaks.indexOf(known)] = { ...known, types: [...known.types, type] };
  }
  return peaks;
}

function settled(verdict: Verdict): VerdictKind {
  if (verdict.switched !== null && verdict.damage < -VERDICT.clear && verdict.switched.fresh > VERDICT.clear) return 'switch';
  if (verdict.scored === 'trade') return 'trade';
  const up: boolean = verdict.scored === 'better' || verdict.move >= VERDICT.move || verdict.gained !== null;
  const down: boolean = verdict.scored === 'worse' || verdict.move <= -VERDICT.move || verdict.lost !== null;
  if (up && down) return 'trade';
  if (up) return 'better';
  if (down) return 'worse';
  return verdict.scored;
}

function settle(verdict: Verdict): Verdict {
  return { ...verdict, kind: settled(verdict) };
}

export function compareBuilds(content: Content, before: Build, after: Build, threat: Threat): Verdict {
  const was: Standing = standingOf(content, before, threat);
  const now: Standing = standingOf(content, after, threat);
  const damage: number = change(now.damage, was.damage);
  const toughness: number = change(now.toughness, was.toughness);
  const power: number = change(now.damage * now.toughness, was.damage * was.toughness);
  const nearby: Threat | null = partOf(threat, false);
  const beyond: Threat | null = partOf(threat, true);
  const here: number = lifeChange(content, before, after, nearby) ?? toughness;
  const ahead: number | null = nearby === null ? null : lifeChange(content, before, after, beyond);
  const powerOf = (life: number): number => (1 + damage) * (1 + life) - 1;
  const raised: ResistedType[] = RESISTED_TYPES.filter((type: ResistedType): boolean => after.stats[RESISTED_STATS[type]] > before.stats[RESISTED_STATS[type]] + VERDICT.absent);
  const moved: ResistedType[] = RESISTED_TYPES.filter((type: ResistedType): boolean => Math.abs(after.stats[RESISTED_STATS[type]] - before.stats[RESISTED_STATS[type]]) > VERDICT.absent);
  const absent: ResistedType[] = raised.filter((type: ResistedType): boolean => shareOf(threat, type) < VERDICT.absent);
  const capped: ResistedType[] = raised.filter((type: ResistedType): boolean => !absent.includes(type) && noGain(content, before, after, threat, type));
  const open: ResistedType[] = raised.filter((type: ResistedType): boolean => !absent.includes(type) && !capped.includes(type));
  const bare: number = effectiveLife(content, withResistance(after.stats, before.stats), now.lead, threat, after.level);
  const fromResistance: number = change(now.toughness, bare);
  const resistanceLed: boolean = Math.abs(fromResistance) >= VERDICT.clear && Math.sign(fromResistance) === Math.sign(toughness) && Math.abs(fromResistance) * 2 >= Math.abs(toughness);
  const against: ResistedType[] = resistanceLed ? moved.filter((type: ResistedType): boolean => shareOf(threat, type) >= VERDICT.absent) : [];
  const scored: VerdictKind = lookedAhead(power, powerOf(here), ahead === null ? null : powerOf(ahead), damage, toughness);
  return settle({
    kind: scored,
    scored,
    power,
    damage,
    toughness,
    here,
    ahead,
    speed: change(effectiveAttackSpeed(after.stats), effectiveAttackSpeed(before.stats)),
    move: change(after.stats.moveSpeed, before.stats.moveSpeed),
    gained: null,
    lost: null,
    switched: null,
    against,
    peaks: peaksOf(content, before, after, threat, open),
    absent,
    looksAhead: beyond !== null,
    capped,
    maxed: [],
  });
}

export function maxedStats(content: Content, before: StatReading, after: StatReading): StatId[] {
  const maxed: StatId[] = [];
  for (const cap of content.player.caps) {
    if ((after.raw[cap.stat] > before.raw[cap.stat] + VERDICT.absent || (cap.stat === 'attackSpeed' && before.raw.attackSpeed > after.raw.attackSpeed + VERDICT.absent)) && before.held[cap.stat] >= cap.max && after.held[cap.stat] >= cap.max) maxed.push(cap.stat);
  }
  return maxed;
}

function readingOf(content: Content, subject: VerdictSubject, equipped: Equipment, build: Build): StatReading {
  return { raw: uncappedStats(content, subject.level, equipped, subject.allocated, bonuses(content, subject), heldGroup(content, equipped)), held: build.stats };
}

function powerGain(content: Content, item: ItemInstance, base: ItemBaseDef, swapped: Equipment): PowerGain {
  const family: FamilyReading | null = familyReading(content, item, swapped);
  return family === null ? { name: base.name, count: 1, of: 1 } : { name: family.name, count: Math.min(family.count, family.complete), of: family.complete };
}

function powerName(content: Content, base: ItemBaseDef | null): string | null {
  if (base === null || base.power === null) return null;
  return content.families.get(base.power.family)?.name ?? base.name;
}

function pathName(content: Content, group: WeaponGroup): string {
  const path: ChartPath | undefined = content.chart.paths.find((entry: ChartPath): boolean => entry.id === group.path);
  return (path?.name ?? group.name).replace(/^the\s+/i, '');
}

function switchOf(content: Content, subject: VerdictSubject, swapped: Equipment, before: Build, after: Build, threat: Threat): WeaponSwitch | null {
  const was: WeaponGroup | null = weaponGroup(content, heldGroup(content, subject.equipped) ?? '');
  const now: WeaponGroup | null = weaponGroup(content, heldGroup(content, swapped) ?? '');
  if (was === null || now === null || was.id === now.id) return null;
  const places: number = content.skillTree.filter((node: SkillTreeNodeDef): boolean => subject.allocated.includes(node.id) && placeBound(node) && placeLive(node, was.id) && !placeLive(node, now.id)).length;
  const becomes: SkillChange[] = before.skills.flatMap((skill: SkillDef | null, index: number): SkillChange[] => {
    const next: SkillDef | null = after.skills[index] ?? null;
    return skill === null || next === null || skill.form === next.form ? [] : [{ from: skill.name, to: next.name }];
  });
  if (places === 0 && becomes.length === 0) return null;
  const bare: VerdictSubject = { ...subject, allocated: [], changes: {} };
  const fresh: number = change(standingOf(content, buildOf(content, bare, swapped), threat).damage, standingOf(content, buildOf(content, bare, subject.equipped), threat).damage);
  return { needs: now.needs, path: pathName(content, was), places, becomes, fresh };
}

function crit(stats: StatBlock): number {
  return 1 + stats.critChance * (stats.critMultiplier - 1);
}

export function attackLine(before: SkillDef | null, after: SkillDef | null, damage: number): string | null {
  if (after === null) return null;
  if (before !== null && before.form !== after.form) return t('{old} → {next}', { old: before.name, next: after.name });
  return percent(damage) === 0 ? null : t('With {skill}', { skill: after.name });
}

function swapDetails(content: Content, before: Build, after: Build, threat: Threat, damage: number): SwapDetails {
  const single = (build: Build): number => build.stats.maxLife / takenScale(content, build.stats, threat, build.level);
  const hit: number = change(single(after), single(before));
  const lines: string[] = [];
  const attack: string | null = attackLine(lead(before).skill, lead(after).skill, damage);
  if (attack !== null) lines.push(attack);
  if (percent(hit) !== 0) lines.push(t('{amount} single-hit survival', { amount: signedPercent(hit) }));
  const gain: number = change(crit(after.stats), crit(before.stats));
  if (percent(gain) !== 0) lines.push(t('{amount} from crits', { amount: signedPercent(gain) }));
  const fromSpeed: number = percent(effectiveAttackSpeed(before.stats));
  const toSpeed: number = percent(effectiveAttackSpeed(after.stats));
  if (fromSpeed !== toSpeed) lines.push(t('{type} {from}% → {to}%', { type: t('Attack Speed'), from: fromSpeed, to: toSpeed }));
  const tiers = new Set(threat.zones.map((zone): number => zone.stormTier));
  for (const tier of tiers) {
    for (const type of RESISTED_TYPES) {
      const effective = (stats: StatBlock): number => percent(resistanceOf(stats, type, content.player.resistance, tier));
      const from: number = effective(before.stats);
      const to: number = effective(after.stats);
      if (from === to) continue;
      const delta: string = t('{type} {from}% → {to}%', { type: t(RESISTED_WORDS[type]), from, to });
      lines.push(tiers.size > 1 ? t('Storm tier {tier} · {delta}', { tier, delta }) : delta);
    }
  }
  return { hit, lines };
}

export function prioritized(verdict: Verdict, priority: Priority): VerdictKind {
  if (priority === 'balanced' || verdict.kind === 'switch' || verdict.details === undefined) return verdict.kind;
  const value: number = priority === 'damage' ? verdict.damage : verdict.details.hit;
  if (Math.abs(value) <= VERDICT.even) return verdict.kind;
  return value > 0 ? 'better' : 'worse';
}

export function itemVerdict(content: Content, subject: VerdictSubject, threat: Threat, item: ItemInstance): Verdict | null {
  const slot: ItemSlot | null = slotOf(content, item);
  const base: ItemBaseDef | null = baseOf(content, item);
  if (slot === null || base === null || isUnidentified(item)) return null;
  const replaced: ItemInstance | null = subject.equipped[slot];
  const swapped: Equipment = { ...subject.equipped, [slot]: item };
  const before: Build = buildOf(content, subject, subject.equipped);
  const after: Build = buildOf(content, subject, swapped);
  const scored: Verdict = compareBuilds(content, before, after, threat);
  const changed: boolean = replaced === null || replaced.base !== item.base;
  return settle({
    ...scored,
    details: swapDetails(content, before, after, threat, scored.damage),
    gained: changed && base.power !== null ? powerGain(content, item, base, swapped) : null,
    lost: changed && replaced !== null ? powerName(content, baseOf(content, replaced)) : null,
    switched: switchOf(content, subject, swapped, before, after, threat),
    maxed: maxedStats(content, readingOf(content, subject, subject.equipped, before), readingOf(content, subject, swapped, after)),
  });
}

function percent(value: number): number {
  return Math.round(value * 100);
}

function signedPercent(value: number): string {
  const rounded: number = percent(value);
  return t('{sign}{amount}%', { sign: rounded < 0 ? '−' : '+', amount: Math.abs(rounded) });
}

function listed(entries: readonly string[]): string {
  const last: string | undefined = entries.at(-1);
  if (last === undefined) return '';
  if (entries.length === 1) return last;
  const head: string = entries.slice(1, -1).reduce((list: string, item: string): string => t('{list}, {item}', { list, item }), entries[0] ?? '');
  return t('{list} and {last}', { list: head, last });
}

function typesListed(types: readonly ResistedType[]): string {
  return listed(types.map((type: ResistedType): string => t(RESISTED_WORDS[type])));
}

interface Part {
  readonly value: number;
  readonly text: string;
  readonly turn: ChangeTurn;
}

export type ChangeTurn = 'gain' | 'loss' | 'mixed';

export interface VerdictChange {
  readonly text: string;
  readonly turn: ChangeTurn;
}

function turnOf(value: number): ChangeTurn {
  return value < 0 ? 'loss' : 'gain';
}

function split(verdict: Verdict): Part | null {
  if (verdict.ahead === null) return null;
  const here: number = percent(verdict.here);
  const ahead: number = percent(verdict.ahead);
  if (here === 0 || ahead === 0 || Math.sign(here) === Math.sign(ahead)) return null;
  const gainAhead: boolean = ahead > 0;
  const aheadText: string = t('{percent} ahead', { percent: signedPercent(verdict.ahead) });
  const hereText: string = t('{percent} here', { percent: signedPercent(verdict.here) });
  const text: string = gainAhead ? t('toughness {gain}, {loss}', { gain: aheadText, loss: hereText }) : t('toughness {gain}, {loss}', { gain: hereText, loss: aheadText });
  return { value: Math.max(verdict.here, verdict.ahead), text, turn: 'mixed' };
}

export function verdictChanges(verdict: Verdict): readonly VerdictChange[] {
  const parts: Part[] = [];
  if (percent(verdict.damage) !== 0) parts.push({ value: verdict.damage, text: t('{percent} damage', { percent: signedPercent(verdict.damage) }), turn: turnOf(verdict.damage) });
  const divided: Part | null = split(verdict);
  if (divided !== null) parts.push(divided);
  else if (percent(verdict.toughness) !== 0) {
    const toughness: string = signedPercent(verdict.toughness);
    const text: string = verdict.against.length === 0 ? t('{percent} toughness', { percent: toughness }) : t('{percent} toughness against {types}', { percent: toughness, types: typesListed(verdict.against) });
    parts.push({ value: verdict.toughness, text, turn: turnOf(verdict.toughness) });
  }
  if (percent(verdict.speed) !== 0) parts.push({ value: verdict.speed, text: t('{percent} attack speed', { percent: signedPercent(verdict.speed) }), turn: turnOf(verdict.speed) });
  if (Math.abs(verdict.move) >= VERDICT.move && percent(verdict.move) !== 0) parts.push({ value: verdict.move, text: t('{percent} movement speed', { percent: signedPercent(verdict.move) }), turn: turnOf(verdict.move) });
  const gained: PowerGain | null = verdict.gained;
  const powers: VerdictChange[] = [];
  if (gained !== null) powers.push({ text: gained.of > 1 ? t('{power} power, {count}/{of} worn', { power: gained.name, count: gained.count, of: gained.of }) : t('{power} power', { power: gained.name }), turn: 'gain' });
  if (verdict.lost !== null) powers.push({ text: t('loses the {power} power', { power: verdict.lost }), turn: 'loss' });
  return [...parts.toSorted((a: Part, b: Part): number => b.value - a.value).map((part: Part): VerdictChange => ({ text: part.text, turn: part.turn })), ...powers];
}

export function verdictParts(verdict: Verdict): readonly string[] {
  return verdictChanges(verdict).map((entry: VerdictChange): string => entry.text);
}

export function placeName(zone: string): string {
  const head: string = zone.split(',')[0]?.trim() ?? zone;
  return t('the {place}', { place: head.replace(/^the\s+/i, '') });
}

function peakText(peak: Peak): string {
  const many: number = peak.types.length > 1 ? 2 : 1;
  const types: string = typesListed(peak.types);
  if (!peak.ahead) return tn('{types} hits hardest here', '{types} hit hardest here', many, { types });
  const place: string = placeName(peak.zone);
  if (percent(peak.toughness) === 0) return tn('{types} hits hardest in {place}', '{types} hit hardest in {place}', many, { types, place });
  return tn('{types} hits hardest in {place}: {percent} toughness there', '{types} hit hardest in {place}: {percent} toughness there', many, { types, place, percent: signedPercent(peak.toughness) });
}

function switchText(switched: WeaponSwitch): string {
  const losses: string[] = [];
  if (switched.places > 0) losses.push(tn('{count} {path} place stops adding damage', '{count} {path} places stop adding damage', switched.places, { path: switched.path }));
  for (const skill of switched.becomes) losses.push(t('{from} becomes {to}', { from: skill.from, to: skill.to }));
  const lost: string = t('with {needs} {losses}', { needs: switched.needs, losses: listed(losses) });
  return percent(switched.fresh) === 0 ? lost : t('{lost} · {percent} damage on an unspent tree', { lost, percent: signedPercent(switched.fresh) });
}

export function verdictNote(verdict: Verdict): string | null {
  const notes: string[] = [];
  if (verdict.switched !== null) notes.push(switchText(verdict.switched));
  const peak: Peak | undefined = verdict.peaks[0];
  if (peak !== undefined) notes.push(peakText(peak));
  if (verdict.absent.length > 0) notes.push(verdict.looksAhead ? t('no {types} here or ahead', { types: typesListed(verdict.absent) }) : t('no {types} nearby', { types: typesListed(verdict.absent) }));
  if (verdict.capped.length > 0) notes.push(t('{types} resistance already capped', { types: typesListed(verdict.capped) }));
  if (verdict.maxed.length > 0) notes.push(t('{stats} already capped', { stats: listed(verdict.maxed.map((stat: StatId): string => t(STAT_WORDS[stat]))) }));
  if (notes.length === 0) return null;
  return notes.map((note: string): string => `${note.charAt(0).toUpperCase()}${note.slice(1)}`).join(' · ');
}
