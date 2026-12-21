import type { CueDef, TakeFilter } from '../../sim/content/audio.ts';
import type { BufferCache } from './cache.ts';

export function takeFilter(cue: CueDef, banks: ReadonlyMap<string, readonly string[]> | undefined, path: string): TakeFilter | undefined {
  return cue.filters?.find((filter: TakeFilter): boolean => banks?.get(filter.sound)?.includes(path) === true);
}

export function lowpass(samples: Float32Array, sampleRate: number, hz: number): void {
  const alpha: number = 1 - Math.exp(-2 * Math.PI * hz / sampleRate);
  let state: number = 0;
  for (let i = 0; i < samples.length; i += 1) {
    state += alpha * ((samples[i] ?? 0) - state);
    samples[i] = state;
  }
}

export function filteredBuffer(context: BaseAudioContext, cache: BufferCache<AudioBuffer>, path: string, input: AudioBuffer, hz: number): AudioBuffer {
  const key: string = 'lowpass:' + hz + ':' + path;
  const cached = cache.get(key);
  if (cached !== undefined) return cached;
  const output = context.createBuffer(input.numberOfChannels, input.length, input.sampleRate);
  for (let index = 0; index < input.numberOfChannels; index += 1) {
    const samples = output.getChannelData(index);
    input.copyFromChannel(samples, index);
    lowpass(samples, input.sampleRate, hz);
  }
  cache.set(key, output);
  return output;
}
