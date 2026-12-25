export const LOUDNESS = {
  blockSeconds: 0.4,
  stepSeconds: 0.1,
  absoluteGate: -70,
  relativeGate: -10,
  offset: -0.691,
  shelfHz: 1681.974450955533,
  shelfGainDb: 3.999843853973347,
  shelfQ: 0.7071752369554196,
  shelfBlend: 0.4996667741545416,
  passHz: 38.13547087602444,
  passQ: 0.5003270373238773,
  voicedFloorDb: -45,
  leadFloorDb: -38,
} as const;

export const VOICE_LEVEL = {
  targetLufs: -22,
  ceilingDb: -1,
  mostBoostDb: 6,
  settleSeconds: 0.1,
  preRollSeconds: 0.012,
  attackSeconds: 0.005,
} as const;

export interface VoiceMeasure {
  readonly loudness: number;
  readonly peak: number;
  readonly seconds: number;
  readonly leadSeconds: number;
  readonly voicedSeconds: number;
}

interface Biquad {
  readonly b0: number;
  readonly b1: number;
  readonly b2: number;
  readonly a1: number;
  readonly a2: number;
}

function shelf(rate: number): Biquad {
  const k: number = Math.tan((Math.PI * LOUDNESS.shelfHz) / rate);
  const vh: number = 10 ** (LOUDNESS.shelfGainDb / 20);
  const vb: number = vh ** LOUDNESS.shelfBlend;
  const a0: number = 1 + k / LOUDNESS.shelfQ + k * k;
  return {
    b0: (vh + (vb * k) / LOUDNESS.shelfQ + k * k) / a0,
    b1: (2 * (k * k - vh)) / a0,
    b2: (vh - (vb * k) / LOUDNESS.shelfQ + k * k) / a0,
    a1: (2 * (k * k - 1)) / a0,
    a2: (1 - k / LOUDNESS.shelfQ + k * k) / a0,
  };
}

function highPass(rate: number): Biquad {
  const k: number = Math.tan((Math.PI * LOUDNESS.passHz) / rate);
  const a0: number = 1 + k / LOUDNESS.passQ + k * k;
  return { b0: 1, b1: -2, b2: 1, a1: (2 * (k * k - 1)) / a0, a2: (1 - k / LOUDNESS.passQ + k * k) / a0 };
}

function stepSums(samples: Float32Array, first: Biquad, second: Biquad, step: number): Float64Array {
  const length: number = samples.length;
  const sums: Float64Array = new Float64Array(Math.ceil(length / step));
  let x1: number = 0;
  let x2: number = 0;
  let y1: number = 0;
  let y2: number = 0;
  let z1: number = 0;
  let z2: number = 0;
  for (let at: number = 0; at < sums.length; at += 1) {
    const end: number = Math.min(length, (at + 1) * step);
    let sum: number = 0;
    for (let index: number = at * step; index < end; index += 1) {
      const x: number = samples[index] ?? 0;
      const y: number = first.b0 * x + first.b1 * x1 + first.b2 * x2 - first.a1 * y1 - first.a2 * y2;
      const z: number = second.b0 * y + second.b1 * y1 + second.b2 * y2 - second.a1 * z1 - second.a2 * z2;
      sum += z * z;
      x2 = x1;
      x1 = x;
      y2 = y1;
      y1 = y;
      z2 = z1;
      z1 = z;
    }
    sums[at] = sum;
  }
  return sums;
}

function blockPowers(channels: readonly Float32Array[], rate: number): number[] {
  const length: number = channels[0]?.length ?? 0;
  const step: number = Math.max(1, Math.round(LOUDNESS.stepSeconds * rate));
  const stepsPerBlock: number = Math.round(LOUDNESS.blockSeconds / LOUDNESS.stepSeconds);
  const powers: number[] = [];
  if (length === 0) return powers;
  const first: Biquad = shelf(rate);
  const second: Biquad = highPass(rate);
  const summed: readonly Float64Array[] = channels.map((channel: Float32Array): Float64Array => stepSums(channel, first, second, step));
  const block: number = Math.min(length, step * stepsPerBlock);
  for (let start: number = 0; start * step + block <= length; start += 1) {
    let sum: number = 0;
    for (const sums of summed) for (let at: number = start; at < start + stepsPerBlock; at += 1) sum += sums[at] ?? 0;
    powers.push(sum / block);
  }
  return powers;
}

function loudnessOf(power: number): number {
  return power > 0 ? LOUDNESS.offset + 10 * Math.log10(power) : -Infinity;
}

function mean(values: readonly number[]): number {
  return values.reduce((sum: number, value: number): number => sum + value, 0) / values.length;
}

export function integratedLoudness(channels: readonly Float32Array[], rate: number): number {
  const powers: number[] = blockPowers(channels, rate);
  const loud: number[] = powers.filter((power: number): boolean => loudnessOf(power) > LOUDNESS.absoluteGate);
  if (loud.length === 0) return -Infinity;
  const gate: number = loudnessOf(mean(loud)) + LOUDNESS.relativeGate;
  const kept: number[] = loud.filter((power: number): boolean => loudnessOf(power) > gate);
  return loudnessOf(mean(kept));
}

export function measureVoice(channels: readonly Float32Array[], rate: number): VoiceMeasure {
  const floor: number = 10 ** (LOUDNESS.voicedFloorDb / 20);
  const leadFloor: number = 10 ** (LOUDNESS.leadFloorDb / 20);
  const length: number = channels[0]?.length ?? 0;
  let peak: number = 0;
  let first: number = length;
  let last: number = -1;
  for (const channel of channels) {
    for (let index: number = 0; index < channel.length; index += 1) {
      const level: number = Math.abs(channel[index] ?? 0);
      if (level > peak) peak = level;
      if (level >= leadFloor && index < first) first = index;
      if (level >= floor && index > last) last = index;
    }
  }
  const leadSeconds: number = first < length && rate > 0 ? Math.max(0, first / rate - VOICE_LEVEL.preRollSeconds) : 0;
  const voicedSeconds: number = rate > 0 ? (last + 1) / rate : 0;
  return { loudness: integratedLoudness(channels, rate), peak, seconds: rate > 0 ? length / rate : 0, leadSeconds, voicedSeconds };
}

export function voiceGain(measure: VoiceMeasure): number {
  if (!Number.isFinite(measure.loudness) || measure.peak <= 0) return 1;
  const wanted: number = VOICE_LEVEL.targetLufs - measure.loudness;
  const headroom: number = VOICE_LEVEL.ceilingDb - 20 * Math.log10(measure.peak);
  return 10 ** (Math.min(wanted, headroom, VOICE_LEVEL.mostBoostDb) / 20);
}

export function spokenSeconds(measure: VoiceMeasure): number {
  const start: number = Math.min(measure.seconds, Math.max(0, measure.leadSeconds));
  const end: number = Math.min(measure.seconds, Math.max(start, measure.voicedSeconds + VOICE_LEVEL.settleSeconds));
  return Math.max(0, end - start);
}
