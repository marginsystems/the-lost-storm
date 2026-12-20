import type { Mixer } from './soundstage.ts';

export interface Graph extends Mixer {
  readonly context: AudioContext;
}
