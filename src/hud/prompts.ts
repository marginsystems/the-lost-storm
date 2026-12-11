import { key, t } from '../../sim/text/translate.ts';

export type Gesture = 'use' | 'alternate';

export interface Prompt {
  readonly gesture: Gesture;
  readonly does: string;
  readonly key: string | null;
}

export interface GestureWords {
  readonly plain: string;
  readonly keyed: string;
}

export interface DeviceWords {
  readonly gestures: Readonly<Record<Gesture, GestureWords | null>>;
  readonly join: string;
}

export const PROMPT_WORDS: Readonly<Record<'desk' | 'touch', DeviceWords>> = {
  desk: {
    gestures: {
      use: { plain: key('Click to {action}'), keyed: key('Click or press {key} to {action}') },
      alternate: { plain: key('Right click to {action}'), keyed: key('Right click or press {key} to {action}') },
    },
    join: ' · ',
  },
  touch: { gestures: { use: { plain: key('Tap to {action}'), keyed: key('Tap to {action}') }, alternate: null }, join: ' · ' },
};

export function use(does: string, keyName: string | null = null): Prompt {
  return { gesture: 'use', does, key: keyName };
}

export function alternate(does: string): Prompt {
  return { gesture: 'alternate', does, key: null };
}

export function deviceWords(touch: boolean): DeviceWords {
  return touch ? PROMPT_WORDS.touch : PROMPT_WORDS.desk;
}

export function promptText(touch: boolean, ...prompts: readonly Prompt[]): string {
  const words: DeviceWords = deviceWords(touch);
  return prompts
    .flatMap((prompt: Prompt): string[] => {
      const gesture: GestureWords | null = words.gestures[prompt.gesture];
      if (gesture === null) return [];
      return [touch || prompt.key === null ? t(gesture.plain, { action: prompt.does }) : t(gesture.keyed, { action: prompt.does, key: prompt.key })];
    })
    .join(words.join);
}

export function openWith(touch: boolean, panel: string, keyName: string): string {
  return touch ? t('Open the {panel} from the top bar', { panel }) : t('Open the {panel} with {key}', { panel, key: keyName });
}
