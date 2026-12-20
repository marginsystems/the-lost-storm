import type { LocaleId } from '../locale/locales.ts';
import type { SpeechHeard } from '../audio/speech-mix.ts';
import type { FetchFn } from '../backend/api.ts';
import type { MinionState } from '../../sim/world/minion-types.ts';

export const COMPANY_AUDIO = {
  timeout: 2200,
  maxBytes: 524288,
} as const;

export type Callout = (clip: string, fighter: MinionState, current: () => boolean) => void;

export interface CompanyAudio {
  readonly language: LocaleId;
  readonly server: string | undefined;
  readonly audible: () => boolean;
  readonly fetch: FetchFn;
  readonly speak: (audio: ArrayBuffer, heard: SpeechHeard) => Promise<void>;
}

export function companyVoice(options: CompanyAudio): Callout {
  const query: string = options.language === 'en' ? '' : `?lang=${options.language}`;
  let playing: boolean = false;
  const play = async (clip: string, fighter: MinionState, current: () => boolean): Promise<void> => {
    if (options.server === undefined || !options.audible() || playing || !current()) return;
    playing = true;
    try {
      const response: Response = await options.fetch(`${options.server}/v1/voice/echo/${encodeURIComponent(clip)}${query}`, { method: 'GET', signal: AbortSignal.timeout(COMPANY_AUDIO.timeout) });
      if (!response.ok || response.headers.get('content-type')?.startsWith('audio/mpeg') !== true) return;
      const audio: ArrayBuffer = await response.arrayBuffer();
      if (audio.byteLength === 0 || audio.byteLength > COMPANY_AUDIO.maxBytes || !current() || !options.audible()) return;
      await options.speak(audio, { kind: 'there', at: { ...fighter.pos }, meant: true });
    } finally {
      playing = false;
    }
  };
  return (clip: string, fighter: MinionState, current: () => boolean): void => {
    void play(clip, fighter, current).catch((): void => undefined);
  };
}
