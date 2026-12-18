import type { AudioSettings } from './settings.ts';
import { createVoiceBus } from './voice-bus.ts';
import groups from '../../data/soundstage.json' with { type: 'json' };

interface Colour {
  readonly bodyHz: number;
  readonly bodyDb: number;
  readonly presenceHz: number;
  readonly presenceDb: number;
  readonly room: number;
}

const COLOURS = {
  steel: { bodyHz: 195, bodyDb: 1.6, presenceHz: 3200, presenceDb: 1.2, room: 0.38 },
  creature: { bodyHz: 155, bodyDb: 1.9, presenceHz: 470, presenceDb: -1.4, room: 0.65 },
  magic: { bodyHz: 380, bodyDb: -1.6, presenceHz: 6900, presenceDb: 1.4, room: 0.92 },
  weight: { bodyHz: 88, bodyDb: 2.6, presenceHz: 310, presenceDb: -2, room: 1 },
  world: { bodyHz: 300, bodyDb: -1, presenceHz: 4100, presenceDb: 0.6, room: 0.3 },
} as const satisfies Record<string, Colour>;

type Channel = keyof typeof COLOURS | 'dry';

const STAGE = {
  mudHz: 285,
  mudDb: -1.7,
  airHz: 6700,
  airDb: 0.9,
  resonance: 0.8,
  rumbleHz: 32,
  roomLowHz: 175,
  roomHighHz: 4200,
  reflections: [
    { delay: 0.024, pan: -0.48, gain: 0.12 },
    { delay: 0.039, pan: 0.57, gain: 0.1 },
    { delay: 0.071, pan: -0.31, gain: 0.063 },
    { delay: 0.113, pan: 0.27, gain: 0.039 },
  ],
  knee: 0.63,
  ceiling: 0.96,
  curveSteps: 2048,
} as const;

interface Soundstage {
  effect(sound: string): AudioNode;
  readonly atmosphere: AudioNode;
  readonly output: AudioNode;
}

const routing: ReadonlyMap<string, Channel> = new Map<string, Channel>([
  ...route('dry'), ...route('steel'), ...route('creature'), ...route('magic'), ...route('weight'),
]);

function route(channel: keyof typeof groups): [string, Channel][] {
  return groups[channel].map((sound: string): [string, Channel] => [sound, channel]);
}

export function channelFor(sound: string): Channel {
  return routing.get(sound) ?? 'world';
}

export function peakCurve(sample: number): number {
  const extra: number = Math.abs(sample) - STAGE.knee;
  if (extra <= 0) return sample;
  const span: number = STAGE.ceiling - STAGE.knee;
  return Math.sign(sample) * (STAGE.knee + span * Math.tanh(extra / span));
}

function filter(context: BaseAudioContext, type: BiquadFilterType, hz: number, db: number = 0): BiquadFilterNode {
  const node: BiquadFilterNode = context.createBiquadFilter();
  node.type = type;
  node.frequency.value = Math.min(hz, context.sampleRate / 2);
  node.gain.value = db;
  node.Q.value = STAGE.resonance;
  return node;
}

function reflections(context: BaseAudioContext, target: AudioNode): AudioNode {
  const input: BiquadFilterNode = filter(context, 'highpass', STAGE.roomLowHz);
  const damped: BiquadFilterNode = filter(context, 'lowpass', STAGE.roomHighHz);
  input.connect(damped);
  for (const tap of STAGE.reflections) {
    const delay: DelayNode = context.createDelay(tap.delay);
    delay.delayTime.value = tap.delay;
    const pan: StereoPannerNode = context.createStereoPanner();
    pan.pan.value = tap.pan;
    const level: GainNode = context.createGain();
    level.gain.value = tap.gain;
    damped.connect(delay).connect(pan).connect(level).connect(target);
  }
  return input;
}

function createSoundstage(context: BaseAudioContext, effects: GainNode, ambience: GainNode, master: GainNode): Soundstage {
  const room: AudioNode = reflections(context, effects);
  const colour = (tone: Colour): AudioNode => {
    const body: BiquadFilterNode = filter(context, 'peaking', tone.bodyHz, tone.bodyDb);
    const presence: BiquadFilterNode = filter(context, 'peaking', tone.presenceHz, tone.presenceDb);
    const send: GainNode = context.createGain();
    send.gain.value = tone.room;
    body.connect(presence).connect(effects);
    presence.connect(send).connect(room);
    return body;
  };
  const channels: Record<Channel, AudioNode> = {
    dry: effects,
    steel: colour(COLOURS.steel),
    creature: colour(COLOURS.creature),
    magic: colour(COLOURS.magic),
    weight: colour(COLOURS.weight),
    world: colour(COLOURS.world),
  };
  const atmosphere: BiquadFilterNode = filter(context, 'highpass', STAGE.rumbleHz);
  atmosphere.connect(filter(context, 'peaking', STAGE.mudHz, STAGE.mudDb)).connect(filter(context, 'highshelf', STAGE.airHz, STAGE.airDb)).connect(ambience);
  const output: WaveShaperNode = context.createWaveShaper();
  output.curve = Float32Array.from({ length: STAGE.curveSteps + 1 }, (_: unknown, i: number): number => peakCurve(2 * i / STAGE.curveSteps - 1));
  master.connect(output);
  return { effect: (sound: string): AudioNode => channels[channelFor(sound)], atmosphere, output };
}

export interface Mixer {
  readonly master: GainNode;
  readonly effects: GainNode;
  readonly voice: GainNode;
  readonly ambience: GainNode;
  readonly muffle: BiquadFilterNode;
  readonly stage: Soundstage;
}

export function createMixer(context: BaseAudioContext, cutoff: number, settings: AudioSettings): Mixer {
  const master: GainNode = context.createGain();
  const effects: GainNode = context.createGain();
  const voice: GainNode = context.createGain();
  const ambience: GainNode = context.createGain();
  const muffle: BiquadFilterNode = context.createBiquadFilter();
  muffle.type = 'lowpass';
  muffle.frequency.value = cutoff;
  master.gain.value = settings.muted ? 0 : settings.volumes.master;
  effects.gain.value = settings.volumes.effects;
  ambience.gain.value = settings.volumes.ambience;
  voice.gain.value = settings.volumes.voice;
  effects.connect(master);
  voice.connect(createVoiceBus(context, master).input);
  ambience.connect(muffle);
  muffle.connect(master);
  const stage: Soundstage = createSoundstage(context, effects, ambience, master);
  stage.output.connect(context.destination);
  return { master, effects, voice, ambience, muffle, stage };
}
