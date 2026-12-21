export const VOICE_WIRE = {
  rate: 16000,
  packet: 640,
} as const;

const FILTER = {
  passband: 0.45,
  lobes: 8,
} as const;

export interface VoiceEncoder {
  push(block: Float32Array): void;
}

interface Filter {
  readonly from: number;
  readonly to: number;
  readonly half: number;
  readonly taps: number;
  readonly weights: Float32Array;
}

function sharedFactor(a: number, b: number): number {
  return b === 0 ? a : sharedFactor(b, a % b);
}

function filterFor(rate: number): Filter {
  const shared: number = sharedFactor(rate, VOICE_WIRE.rate);
  const from: number = rate / shared;
  const to: number = VOICE_WIRE.rate / shared;
  const cutoff: number = (2 * FILTER.passband * Math.min(from, to)) / from;
  const half: number = Math.ceil((FILTER.lobes * Math.max(from, to)) / to);
  const taps: number = half * 2;
  const weights: Float32Array = new Float32Array(taps * to);
  for (let phase: number = 0; phase < to; phase += 1) {
    let total: number = 0;
    for (let tap: number = 0; tap < taps; tap += 1) {
      const away: number = tap - half + 1 - phase / to;
      const turn: number = Math.PI * cutoff * away;
      const weight: number = (away === 0 ? 1 : Math.sin(turn) / turn) * (0.5 + 0.5 * Math.cos((Math.PI * away) / half));
      weights[phase * taps + tap] = weight;
      total += weight;
    }
    for (let tap: number = 0; tap < taps; tap += 1) weights[phase * taps + tap] = (weights[phase * taps + tap] ?? 0) / total;
  }
  return { from, to, half, taps, weights };
}

function companded(sample: number): number {
  const magnitude: number = Math.min(1, Math.abs(sample));
  return (sample < 0 ? 128 : 0) + Math.round((127 * Math.log1p(255 * magnitude)) / Math.log(256));
}

export function createVoiceEncoder(contextRate: number, send: (packet: Uint8Array) => void): VoiceEncoder {
  const rate: number = Math.round(contextRate);
  const packet: Uint8Array = new Uint8Array(VOICE_WIRE.packet);
  let filled: number = 0;
  const put = (sample: number): void => {
    packet[filled] = companded(sample);
    filled += 1;
    if (filled < packet.length) return;
    filled = 0;
    send(packet);
  };
  if (rate === VOICE_WIRE.rate) {
    return {
      push(block: Float32Array): void {
        for (const sample of block) put(sample);
      },
    };
  }
  const { from, to, half, taps, weights } = filterFor(rate);
  const recent: Float32Array = new Float32Array(taps);
  let cursor: number = 0;
  let wait: number = half + 1;
  let phase: number = 0;
  const mixed = (): number => {
    let sum: number = 0;
    for (let tap: number = 0; tap < taps; tap += 1) sum += (recent[(cursor + tap) % taps] ?? 0) * (weights[phase * taps + tap] ?? 0);
    return sum;
  };
  return {
    push(block: Float32Array): void {
      for (const sample of block) {
        recent[cursor] = sample;
        cursor = (cursor + 1) % taps;
        wait -= 1;
        while (wait === 0) {
          put(mixed());
          phase += from;
          wait = Math.floor(phase / to);
          phase %= to;
        }
      }
    },
  };
}
