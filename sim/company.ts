import { readTeam, teamVictory, type TeamMemory } from './rl/echo-team.ts';
import { finishEncounter } from './rl/echo-experience.ts';
import { readEchoMemory, type EchoMemory } from './rl/echo-memory.ts';
import type { Content, ItemSlot, SkillDef } from './content/types.ts';
import { COMPANY_CAST } from './echo-lines.ts';
import { isUnidentified } from './identify.ts';
import { emptyEquipment, isStoryItem, itemMods, rarityRank, slotOf } from './items.ts';
import type { Equipment, ItemInstance, MonsterState, PlayerState, World } from './world/types.ts';

export const COMPANY_SLOTS: readonly ItemSlot[] = ['weapon', 'head', 'chest', 'legs', 'feet'];
export const COMPANY_STORED: readonly ItemSlot[] = [...COMPANY_SLOTS, 'charm'];
export const COMPANY_LIMITS = {
  level: 30, baseXp: 80, stepXp: 40, finish: 0.25, damageStep: 0.01,
  itemBase: 0.02, itemStep: 0.001, rarityStep: 0.005, itemCap: 0.08,
  inheritance: 0.25, flatRate: 0.001, damageCap: 0.15, speedCap: 0.2, critCap: 0.1,
} as const;

export interface Companion {
  memory?: EchoMemory;
  team?: TeamMemory;
  readonly id: string;
  readonly gear: Equipment;
  xp: number;
  kills: number;
  damage: number;
}

export interface CompanyStats {
  readonly level: number;
  readonly progress: number;
  readonly needed: number;
  readonly damage: number;
  readonly speed: number;
  readonly crit: number;
}

export function companyKnown(content: Content, player: Pick<PlayerState, 'company' | 'learned'>): boolean {
  if (player.company.some((member: Companion): boolean => member.xp > 0 || Object.values(member.gear).some((item: ItemInstance | null): boolean => item !== null))) return true;
  return player.learned.some((id: string): boolean => {
    const skill: SkillDef | undefined = content.skills.get(id);
    return skill !== undefined && skill.delivery.type === 'summon' && skill.delivery.companyHome !== undefined;
  });
}

export function companyCopy(source: readonly Companion[] = []): Companion[] {
  return COMPANY_CAST.map((member): Companion => {
    const saved: Companion | undefined = source.find((entry: Companion): boolean => entry.id === member.id);
    const memory = readEchoMemory(saved?.memory);
    const copy: Companion = { id: member.id, gear: { ...(saved?.gear ?? emptyEquipment()) }, xp: saved?.xp ?? 0, kills: saved?.kills ?? 0, damage: saved?.damage ?? 0 };
    if (memory !== undefined) copy.memory = memory;
    const team = readTeam(saved?.team, member.id);
    if (team !== undefined) copy.team = team;
    return copy;
  });
}

function threshold(level: number): number {
  return (level - 1) * (COMPANY_LIMITS.baseXp + (level - 2) * COMPANY_LIMITS.stepXp / 2);
}

export const COMPANY_MAX_XP: number = threshold(COMPANY_LIMITS.level);

export function companyStats(content: Content, member: Companion): CompanyStats {
  const cap = COMPANY_LIMITS;
  let level: number = 1;
  while (level < cap.level && member.xp >= threshold(level + 1)) level += 1;
  let damage: number = (level - 1) * cap.damageStep;
  let bonus: number = 0;
  let speed: number = 0;
  let crit: number = 0;
  for (const slot of COMPANY_SLOTS) {
    const item: ItemInstance | null = member.gear[slot];
    if (item === null) continue;
    damage += Math.min(cap.itemCap, cap.itemBase + item.level * cap.itemStep + rarityRank(content, item.rarity) * cap.rarityStep);
    for (const mod of itemMods(content, item)) {
      const value: number = Math.max(0, mod.value);
      if (mod.stat === 'damagePercent') bonus += value * cap.inheritance;
      if (mod.stat === 'damageMin' || mod.stat === 'damageMax') bonus += value * cap.flatRate;
      if (mod.stat === 'attackSpeed') speed += value * cap.inheritance;
      if (mod.stat === 'critChance') crit += value * cap.inheritance;
    }
  }
  return {
    level, progress: member.xp - threshold(level), needed: level === cap.level ? 0 : threshold(level + 1) - threshold(level),
    damage: damage + Math.min(cap.damageCap, bonus), speed: Math.min(cap.speedCap, speed), crit: Math.min(cap.critCap, crit),
  };
}

export function companySlot(content: Content, item: ItemInstance, stored: boolean = false): ItemSlot | null {
  const slot: ItemSlot | null = slotOf(content, item);
  return slot !== null && (stored ? COMPANY_STORED : COMPANY_SLOTS).includes(slot) && !isStoryItem(content, item) && !isUnidentified(item) ? slot : null;
}

export interface CompanyCommand {
  readonly type: 'company_gear';
  readonly member: number;
  readonly uid: number;
  readonly action: 'wear' | 'return';
}

export function changeCompanyGear(world: World, command: CompanyCommand, player: PlayerState = world.player): void {
  const member: Companion | undefined = player.company[command.member];
  if (member === undefined || !player.alive) return;
  if (world.setAside !== null) {
    world.events.push({ type: 'notice', reason: 'duel_gear', hero: player.id });
    return;
  }
  if (command.action === 'wear') {
    const index: number = player.inventory.findIndex((item: ItemInstance | null): boolean => item?.uid === command.uid);
    const item: ItemInstance | null = player.inventory[index] ?? null;
    if (item === null) return;
    const slot: ItemSlot | null = companySlot(world.content, item);
    if (slot === null) return;
    player.inventory[index] = member.gear[slot];
    member.gear[slot] = item;
  } else {
    const slot: ItemSlot | undefined = COMPANY_STORED.find((key: ItemSlot): boolean => member.gear[key]?.uid === command.uid);
    if (slot === undefined) return;
    const free: number = player.inventory.indexOf(null);
    if (free < 0) {
      world.events.push({ type: 'notice', reason: 'inventory_full', hero: player.id });
      return;
    }
    player.inventory[free] = member.gear[slot];
    member.gear[slot] = null;
  }
  world.events.push({ type: 'character_changed' });
}

interface Contribution {
  readonly hits: Map<Companion, number>;
  finisher: Companion | null;
}

const credit: WeakMap<MonsterState, Contribution> = new WeakMap();

export function companyHit(target: MonsterState, member: Companion, dealt: number): void {
  if (dealt <= 0) return;
  const score: Contribution = credit.get(target) ?? { hits: new Map<Companion, number>(), finisher: null };
  score.hits.set(member, (score.hits.get(member) ?? 0) + dealt);
  member.damage += dealt;
  if (target.life <= 0) score.finisher = member;
  credit.set(target, score);
}

export function rewardCompany(target: MonsterState, hero: PlayerState, xp: number): void {
  const score: Contribution | undefined = credit.get(target);
  if (score === undefined) return;
  for (const member of hero.company) {
    const damage: number = score.hits.get(member) ?? 0;
    if (damage <= 0) continue;
    const finished: boolean = member === score.finisher;
    teamVictory(target, hero, member);
    finishEncounter(target, hero, member, finished);
    if (finished) member.kills += 1;
    const share: number = Math.min(1, damage / Math.max(1, target.maxLife) + (finished ? COMPANY_LIMITS.finish : 0));
    member.xp = Math.min(COMPANY_MAX_XP, member.xp + Math.round(xp * share));
  }
}
