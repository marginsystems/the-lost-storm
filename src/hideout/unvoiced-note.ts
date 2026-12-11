import type { UnvoicedReason } from '../backend/voice-protocol.ts';
import { key, t } from '../../sim/text/translate.ts';

export const UNVOICED_NOTES: Readonly<Record<UnvoicedReason, string>> = {
  guest: key('Sign in to have your lines spoken aloud in the Hideout.'),
  level: key('Your lines are spoken aloud from level 5. Until then they go as text.'),
  daily: key('You have spoken your 60 lines aloud today. The rest go as text until tomorrow.'),
  budget: key('Spoken lines are resting until next month. Yours go as text.'),
};

export interface UnvoicedNotes {
  note(reason: UnvoicedReason): string | null;
}

export function createUnvoicedNotes(): UnvoicedNotes {
  const told: Set<UnvoicedReason> = new Set<UnvoicedReason>();
  return {
    note(reason: UnvoicedReason): string | null {
      if (told.has(reason)) return null;
      told.add(reason);
      return t(UNVOICED_NOTES[reason]);
    },
  };
}
