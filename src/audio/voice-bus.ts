export const VOICE_BUS = {
  highPassHz: 80,
  highPassQ: Math.SQRT1_2,
  compressorThresholdDb: -20,
  compressorKneeDb: 18,
  compressorRatio: 2.4,
  compressorAttackSeconds: 0.008,
  compressorReleaseSeconds: 0.16,
  dryGain: 0.94,
  roomCutoffHz: 2600,
  duckHoldSeconds: 0.55,
  taps: [
    { delay: 0.017, gain: 0.065, pan: -0.35 },
    { delay: 0.029, gain: 0.048, pan: 0.38 },
    { delay: 0.047, gain: 0.032, pan: -0.12 },
  ],
} as const;

export interface RoomTap {
  readonly delay: number;
  readonly gain: number;
  readonly pan: number;
}

export interface VoiceBus {
  readonly input: GainNode;
  release(): void;
}

export interface DuckHold {
  readonly ducked: boolean;
  change(delta: number): boolean;
  step(dt: number): boolean;
  releaseNow(): boolean;
}

export function createDuckHold(holdSeconds: number = VOICE_BUS.duckHoldSeconds): DuckHold {
  let active: number = 0;
  let holdLeft: number = 0;
  let isDucked: boolean = false;
  return {
    get ducked(): boolean {
      return isDucked;
    },
    change(delta: number): boolean {
      const before: boolean = isDucked;
      active = Math.max(0, active + delta);
      if (active > 0) {
        holdLeft = 0;
        isDucked = true;
      } else if (before) {
        holdLeft = holdSeconds;
        isDucked = holdLeft > 0;
      }
      return isDucked !== before;
    },
    step(dt: number): boolean {
      if (active > 0 || holdLeft <= 0) return false;
      holdLeft = Math.max(0, holdLeft - dt);
      if (holdLeft > 0) return false;
      const before: boolean = isDucked;
      isDucked = false;
      return before;
    },
    releaseNow(): boolean {
      if (active > 0) return false;
      holdLeft = 0;
      const before: boolean = isDucked;
      isDucked = false;
      return before;
    },
  };
}

export function createVoiceBus(context: BaseAudioContext, destination: AudioNode): VoiceBus {
  const nodes: AudioNode[] = [];
  const keep = <T extends AudioNode>(node: T): T => {
    nodes.push(node);
    return node;
  };
  const input: GainNode = keep(context.createGain());
  const highPass: BiquadFilterNode = keep(context.createBiquadFilter());
  highPass.type = 'highpass';
  highPass.frequency.value = VOICE_BUS.highPassHz;
  highPass.Q.value = VOICE_BUS.highPassQ;
  const compressor: DynamicsCompressorNode = keep(context.createDynamicsCompressor());
  compressor.threshold.value = VOICE_BUS.compressorThresholdDb;
  compressor.knee.value = VOICE_BUS.compressorKneeDb;
  compressor.ratio.value = VOICE_BUS.compressorRatio;
  compressor.attack.value = VOICE_BUS.compressorAttackSeconds;
  compressor.release.value = VOICE_BUS.compressorReleaseSeconds;
  const dry: GainNode = keep(context.createGain());
  dry.gain.value = VOICE_BUS.dryGain;
  const roomTone: BiquadFilterNode = keep(context.createBiquadFilter());
  roomTone.type = 'lowpass';
  roomTone.frequency.value = VOICE_BUS.roomCutoffHz;

  input.connect(highPass);
  highPass.connect(compressor);
  compressor.connect(dry);
  dry.connect(destination);
  compressor.connect(roomTone);

  for (const tap of VOICE_BUS.taps) {
    const delay: DelayNode = keep(context.createDelay(0.1));
    delay.delayTime.value = tap.delay;
    const gain: GainNode = keep(context.createGain());
    gain.gain.value = tap.gain;
    const panner: StereoPannerNode = keep(context.createStereoPanner());
    panner.pan.value = tap.pan;
    roomTone.connect(delay);
    delay.connect(gain);
    gain.connect(panner);
    panner.connect(destination);
  }

  return {
    input,
    release(): void {
      for (const node of nodes) node.disconnect();
    },
  };
}
