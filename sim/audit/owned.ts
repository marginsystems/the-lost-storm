import { isUnidentified } from '../identify.ts';
import type { ItemSlot } from '../content/types.ts';
import { ITEM_SLOTS } from '../content/types.ts';
import { baseOf, slotOf } from '../items.ts';
import { wouldPassLimit } from '../powers.ts';
import { heldGroup } from '../weapons.ts';
import type { Equipment, ItemInstance } from '../world/types.ts';
import { gainOf, scoreOf } from './scale.ts';
import type { Aim, AuditSubject, Bench, Gain, Worth } from './scale.ts';

export const OWNED = { leastGain: 0.015, rounds: 4, shownPerSlot: 3, triedPerSlot: 4 } as const;

export type Whereabouts = 'bag' | 'satchel' | 'stash';

export interface OwnedItem {
  readonly item: ItemInstance;
  readonly slot: ItemSlot;
  readonly kept: Whereabouts;
}

export interface OwnedReading extends OwnedItem {
  readonly worth: Worth;
  readonly gain: Gain;
  readonly fits: boolean;
}

export interface Swap extends OwnedItem {
  readonly replaces: ItemInstance | null;
  readonly gain: Gain;
}

export interface Plan {
  readonly aim: Aim;
  readonly swaps: readonly Swap[];
  readonly gain: Gain;
  readonly worth: Worth;
  readonly equipped: Equipment;
}

export interface Unread {
  readonly kept: Whereabouts;
  readonly count: number;
  readonly highest: number;
}

const PLACES: readonly Whereabouts[] = ['bag', 'satchel', 'stash'];

function heldIn(subject: AuditSubject, kept: Whereabouts): readonly ItemInstance[] {
  const slots: Readonly<Record<Whereabouts, readonly (ItemInstance | null)[]>> = { bag: subject.inventory, satchel: subject.satchel, stash: subject.stash };
  return slots[kept].filter((item: ItemInstance | null): item is ItemInstance => item !== null);
}

export function ownedGear(bench: Bench): readonly OwnedItem[] {
  return PLACES.flatMap((kept: Whereabouts): OwnedItem[] => heldIn(bench.subject, kept).flatMap((item: ItemInstance): OwnedItem[] => {
    const slot: ItemSlot | null = slotOf(bench.content, item);
    return slot === null || isUnidentified(item) ? [] : [{ item, slot, kept }];
  }));
}

export function unreadGear(bench: Bench): readonly Unread[] {
  return PLACES.flatMap((kept: Whereabouts): Unread[] => {
    const veiled: readonly ItemInstance[] = heldIn(bench.subject, kept).filter((item: ItemInstance): boolean => slotOf(bench.content, item) !== null && isUnidentified(item));
    return veiled.length === 0 ? [] : [{ kept, count: veiled.length, highest: Math.max(...veiled.map((item: ItemInstance): number => item.level)) }];
  });
}

export function wearing(equipped: Equipment, slot: ItemSlot, item: ItemInstance): Equipment {
  return { ...equipped, [slot]: item };
}

function turnsMainSkill(bench: Bench): boolean {
  const worn: ItemInstance | null = bench.subject.equipped.weapon;
  return worn !== null && (baseOf(bench.content, worn)?.power?.variants.length ?? 0) > 0;
}

export function keepsStyle(bench: Bench, slot: ItemSlot, item: ItemInstance): boolean {
  if (slot !== 'weapon' || bench.subject.equipped.weapon === null) return true;
  const swapped: Equipment = wearing(bench.subject.equipped, slot, item);
  if (heldGroup(bench.content, swapped) !== heldGroup(bench.content, bench.subject.equipped)) return false;
  return !turnsMainSkill(bench) || bench.worth({ equipped: swapped }).lead?.form === bench.now.lead?.form;
}

export function readOwned(bench: Bench, entry: OwnedItem): OwnedReading {
  const worth: Worth = bench.worth({ equipped: wearing(bench.subject.equipped, entry.slot, entry.item) });
  return { ...entry, worth, gain: gainOf(worth, bench.now), fits: keepsStyle(bench, entry.slot, entry.item) };
}

function power(gain: Gain): number {
  return (1 + gain.damage) * (1 + gain.toughness);
}

export function bestPerSlot(readings: readonly OwnedReading[]): readonly OwnedReading[] {
  return ITEM_SLOTS.flatMap((slot: ItemSlot): OwnedReading[] => readings.filter((entry: OwnedReading): boolean => entry.slot === slot && entry.fits).toSorted((a: OwnedReading, b: OwnedReading): number => power(b.gain) - power(a.gain)).slice(0, OWNED.shownPerSlot));
}

function triedFor(readings: readonly OwnedReading[], aim: Aim): readonly OwnedReading[] {
  return ITEM_SLOTS.flatMap((slot: ItemSlot): OwnedReading[] => readings.filter((entry: OwnedReading): boolean => entry.slot === slot && entry.fits).toSorted((a: OwnedReading, b: OwnedReading): number => scoreOf(b.worth, aim) - scoreOf(a.worth, aim)).slice(0, OWNED.triedPerSlot));
}

function climbed(bench: Bench, choices: readonly OwnedItem[], aim: Aim): Equipment {
  let equipped: Equipment = bench.subject.equipped;
  let score: number = scoreOf(bench.worth({ equipped }), aim);
  for (let round: number = 0; round < OWNED.rounds; round += 1) {
    const before: number = score;
    for (const { slot, item } of choices) {
      if (equipped[slot]?.uid === item.uid || wouldPassLimit(bench.content, equipped, item)) continue;
      const next: Equipment = wearing(equipped, slot, item);
      const found: number = scoreOf(bench.worth({ equipped: next }), aim);
      if (found <= score) continue;
      equipped = next;
      score = found;
    }
    if (score - before < OWNED.leastGain) break;
  }
  return equipped;
}

function pruned(bench: Bench, equipped: Equipment, aim: Aim): Equipment {
  let kept: Equipment = equipped;
  for (const slot of ITEM_SLOTS) {
    const worn: ItemInstance | null = bench.subject.equipped[slot];
    if (kept[slot] === worn) continue;
    const back: Equipment = { ...kept, [slot]: worn };
    if (worn !== null && wouldPassLimit(bench.content, kept, worn)) continue;
    if (scoreOf(bench.worth({ equipped: kept }), aim) - scoreOf(bench.worth({ equipped: back }), aim) < OWNED.leastGain) kept = back;
  }
  return kept;
}

export function planFor(bench: Bench, readings: readonly OwnedReading[], aim: Aim): Plan {
  const equipped: Equipment = pruned(bench, climbed(bench, triedFor(readings, aim), aim), aim);
  const worth: Worth = bench.worth({ equipped });
  const swaps: readonly Swap[] = readings.filter((entry: OwnedReading): boolean => equipped[entry.slot] === entry.item).map((entry: OwnedReading): Swap => ({ item: entry.item, slot: entry.slot, kept: entry.kept, gain: entry.gain, replaces: bench.subject.equipped[entry.slot] }));
  return { aim, swaps, gain: gainOf(worth, bench.now), worth, equipped };
}
