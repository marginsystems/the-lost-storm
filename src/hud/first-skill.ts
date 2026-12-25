import type { Timers } from '../backend/backend.ts';

export const FIRST_SKILL = {
  restMs: 1300,
  stays: ['pointerdown', 'wheel', 'keydown'],
} as const;

export interface FirstSkillDeps {
  readonly panel: Pick<EventTarget, 'addEventListener' | 'removeEventListener'>;
  readonly timers: Timers;
  readonly neverCast: (skill: string) => boolean;
  readonly close: () => void;
}

export interface FirstSkill {
  chosen(skill: string | null): void;
  stay(): void;
}

export function createFirstSkill(deps: FirstSkillDeps): FirstSkill {
  let cancel: (() => void) | null = null;
  const stay = (): void => {
    if (cancel === null) return;
    cancel();
    cancel = null;
    for (const type of FIRST_SKILL.stays) deps.panel.removeEventListener(type, stay);
  };
  return {
    stay,
    chosen(skill: string | null): void {
      stay();
      if (skill === null) return;
      for (const type of FIRST_SKILL.stays) deps.panel.addEventListener(type, stay, { passive: true });
      cancel = deps.timers.after(FIRST_SKILL.restMs, (): void => {
        stay();
        if (deps.neverCast(skill)) deps.close();
      });
    },
  };
}
