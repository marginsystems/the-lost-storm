import { t } from '../../sim/text/translate.ts';
import type { BlowKind, DeathLesson } from '../../sim/world/death-lesson.ts';

export const DEATH_ADVICE = { lines: 2, levelGap: 3 } as const;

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
