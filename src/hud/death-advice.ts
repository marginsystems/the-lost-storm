import type { DepthLaw } from '../../sim/content/run-table-types.ts';
import type { Content } from '../../sim/content/types.ts';
import { t } from '../../sim/text/translate.ts';
import type { BlowKind, DeathLesson, RunLesson } from '../../sim/world/death-lesson.ts';

export const DEATH_ADVICE = { lines: 2, levelGap: 3, runLines: 6, lightBlow: 0.15 } as const;

export type AdviceKind = 'lesson' | 'powers' | 'law' | 'rule' | 'toll' | 'hoard';

export interface AdviceLine {
  readonly kind: AdviceKind;
  readonly text: string;
}

function blowText(kind: BlowKind, lesson: DeathLesson): string {
  switch (kind) {
    case 'crush':
      return t('This blow takes {percent}% of your life. Leave the ring before it lands.', { percent: Math.round(lesson.lifeShare * 100) });
    case 'ring':
      return t('Leave the ring on the ground before the blow lands.');
    case 'swing':
      return t('Step behind the enemy or out of reach when it draws back to swing.');
    case 'leap':
      return t('It lands where you stood. Move away when it jumps.');
    case 'shot':
      return t('Step to the side when it takes aim.');
    case 'ground':
      return t('Do not stay on marked ground.');
    case 'burn':
      return t('The burn outlasts the hit. Save a drink for it.');
  }
  return '';
}

function levelText(lesson: DeathLesson): string | null {
  if (lesson.foeLevel === null || lesson.foeLevel - lesson.heroLevel < DEATH_ADVICE.levelGap) return null;
  return t('It was level {foe} and you are level {hero}.', { foe: lesson.foeLevel, hero: lesson.heroLevel });
}

function secondLine(lesson: DeathLesson): string | null {
  return levelText(lesson) ?? (lesson.drinkLeft ? t('Your Life Flask still held a drink.') : null);
}

export function adviceLines(lesson: DeathLesson | null): readonly string[] {
  if (lesson === null) return [];
  const lines: readonly (string | null)[] = [lesson.blow === null ? null : blowText(lesson.blow, lesson), secondLine(lesson)];
  return lines.filter((line: string | null): line is string => line !== null).slice(0, DEATH_ADVICE.lines);
}

function powersLine(content: Content, run: RunLesson): AdviceLine[] {
  const powers: readonly string[] = run.powers.flatMap((id: string): string[] => {
    const prefix: string | undefined = content.monsterMods.get(id)?.prefix;
    return prefix === undefined ? [] : [prefix];
  });
  return powers.length === 0 ? [] : [{ kind: 'powers', text: t('Its powers: {powers}', { powers: powers.join(' · ') }) }];
}

function lawLines(content: Content, run: RunLesson): AdviceLine[] {
  const law: DepthLaw | undefined = (content.runTable.laws ?? []).find((entry: DepthLaw): boolean => entry.id === run.law);
  return law === undefined ? [] : [{ kind: 'law', text: t('Law of this depth: {law}', { law: law.name }) }, { kind: 'rule', text: law.text }];
}

function tollLines(run: RunLesson): AdviceLine[] {
  if (run.cost <= 0) return [];
  const toll: AdviceLine = { kind: 'toll', text: run.late ? t('The clock has run out. No new depth opens.') : t('This fall took {seconds} s from the clock.', { seconds: run.cost }) };
  return run.hoardLost ? [toll, { kind: 'hoard', text: t('The hoard is lost.') }] : [toll];
}

function nextTry(content: Content, lesson: DeathLesson, run: RunLesson): AdviceLine[] {
  const drink: string | null = lesson.drinkLeft ? t('Your Life Flask still held a drink.') : null;
  const blow: string | null = lesson.blow === null ? null : blowText(lesson.blow, lesson);
  const power: string | undefined = run.powers.map((id: string): string => content.monsterMods.get(id)?.line ?? '').find((line: string): boolean => line !== '');
  const text: string | undefined = (run.share < DEATH_ADVICE.lightBlow ? (drink ?? blow) : (blow ?? drink)) ?? power;
  return text === undefined ? [] : [{ kind: 'lesson', text }];
}

export function fallLines(content: Content, lesson: DeathLesson | null): readonly AdviceLine[] {
  const run: RunLesson | null = lesson?.run ?? null;
  if (lesson === null || run === null) return adviceLines(lesson).map((text: string): AdviceLine => ({ kind: 'lesson', text }));
  return [...powersLine(content, run), ...lawLines(content, run), ...nextTry(content, lesson, run), ...tollLines(run)];
}
