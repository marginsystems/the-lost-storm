import type { AudioControls, AudioSettings } from '../audio/settings.ts';
import { VOICE_WIRE } from './voice-encode.ts';

const MICROPHONE_FAULTS: ReadonlySet<string> = new Set<string>(['NotAllowedError', 'NotFoundError', 'NotReadableError', 'SecurityError']);

export function microphoneRefused(fault: unknown): boolean {
  return fault instanceof Error && MICROPHONE_FAULTS.has(fault.name);
}

export interface VoiceAudio {
  enable(): Promise<void>;
  start(send: (audio: string) => void): Promise<void>;
  stop(): void;
  close(): void;
  play(name: string, audio: string): void;
}

export function voiceAudio(controls: AudioControls): VoiceAudio {
  let context: AudioContext | null = null;
  let capture: AudioContext | null = null;
  let gain: GainNode | null = null;
  let source: MediaStreamAudioSourceNode | null = null;
  let processor: AudioWorkletNode | null = null;
  let generation: number = 0;
  let loaded: Promise<void> | null = null;
  const times: Map<string, number> = new Map();
  const volume = (settings: AudioSettings): void => {
    if (gain !== null) gain.gain.value = settings.muted ? 0 : settings.volumes.master * settings.volumes.voice;
  };
  controls.subscribe(volume);

  const stop = (): void => {
    generation++;
    if (processor !== null) {
      processor.port.close();
      processor.disconnect();
      processor = null;
    }
    source?.disconnect();
    for (const track of source?.mediaStream.getTracks() ?? []) track.stop();
    source = null;
  };

  return {
    async enable(): Promise<void> {
      const ctx = new AudioContext({ sampleRate: VOICE_WIRE.rate });
      context = ctx;
      gain = ctx.createGain();
      gain.connect(ctx.destination);
      volume(controls.get());
      await ctx.resume();
    },
    async start(send: (audio: string) => void): Promise<void> {
      if (context === null) return;
      const ctx = capture ?? new AudioContext();
      capture = ctx;
      const id: number = ++generation;
      await ctx.resume();
      loaded ??= import('./voice-processor.ts?worker&url').then(async (module): Promise<void> => ctx.audioWorklet.addModule(module.default));
      await loaded;
      if (id !== generation) return;
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 } });
      try {
        if (id !== generation) return;
        source = ctx.createMediaStreamSource(stream);
        processor = new AudioWorkletNode(ctx, 'voice-capture', { numberOfOutputs: 0, channelCount: 1 });
        processor.port.addEventListener('message', (event: MessageEvent<unknown>): void => {
          if (generation === id && event.data instanceof Uint8Array) send(btoa(String.fromCharCode(...event.data)));
        });
        processor.port.start();
        source.connect(processor);
      } finally {
        if (source?.mediaStream !== stream) for (const track of stream.getTracks()) track.stop();
      }
    },
    stop,
    close(): void {
      stop();
      times.clear();
      void context?.close();
      context = null;
      void capture?.close();
      capture = null;
      loaded = null;
      gain = null;
    },
    play(name: string, audio: string): void {
      const ctx = context;
      if (ctx?.state !== 'running' || gain === null || gain.gain.value === 0) return;
      const now: number = ctx.currentTime;
      const next: number = times.get(name) ?? 0;
      if (next > now + 0.25) return;
      const start: number = next < now ? now + 0.06 : next;
      const samples: string = atob(audio);
      const buffer = ctx.createBuffer(1, samples.length, VOICE_WIRE.rate);
      const data = buffer.getChannelData(0);
      for (let index = 0; index < samples.length; index++) {
        const code = samples.charCodeAt(index);
        data[index] = (code >= 128 ? -1 : 1) * (256 ** ((code % 128) / 127) - 1) / 255;
      }
      const node = ctx.createBufferSource();
      node.buffer = buffer;
      node.connect(gain);
      node.start(start);
      if (times.size > 64) times.clear();
      times.set(name, start + buffer.duration);
    },
  };
}
