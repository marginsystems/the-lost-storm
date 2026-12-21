import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULT_SETTINGS } from '../audio/settings.ts';
import type { AudioControls } from '../audio/settings.ts';
import { microphoneRefused, voiceAudio } from './voice-audio.ts';
import type { VoiceAudio } from './voice-audio.ts';

const DEVICE_RATE: number = 48000;
const controls: AudioControls = { get: () => DEFAULT_SETTINGS, setVolume: (): void => undefined, setMuted: (): void => undefined, subscribe: (): void => undefined };

class FakeNode {
  readonly gain = { value: 1 };
  connect(): void {
    return;
  }
  disconnect(): void {
    return;
  }
}

class FakeSource extends FakeNode {
  readonly mediaStream: FakeStream;
  constructor(stream: FakeStream) {
    super();
    this.mediaStream = stream;
  }
}

class FakeStream {
  live: number = 1;
  readonly rate: number = DEVICE_RATE;
  getTracks(): { stop(): void }[] {
    return [{ stop: (): void => { this.live = 0; } }];
  }
}

const contexts: FakeContext[] = [];
const streams: FakeStream[] = [];
const captures: FakeCapture[] = [];

class FakeContext {
  readonly sampleRate: number;
  readonly destination = new FakeNode();
  readonly modules: unknown[] = [];
  readonly audioWorklet = { addModule: (url: unknown): Promise<void> => { this.modules.push(url); return Promise.resolve(); } };
  state: string = 'suspended';
  constructor(options?: { readonly sampleRate?: number }) {
    this.sampleRate = options?.sampleRate ?? DEVICE_RATE;
    contexts.push(this);
  }
  createGain(): FakeNode {
    return new FakeNode();
  }
  createMediaStreamSource(stream: FakeStream): FakeSource {
    if (stream.rate !== this.sampleRate) throw new DOMException('different sample rate', 'NotSupportedError');
    return new FakeSource(stream);
  }
  resume(): Promise<void> {
    this.state = 'running';
    return Promise.resolve();
  }
  close(): Promise<void> {
    this.state = 'closed';
    return Promise.resolve();
  }
}

class FakeCapture extends FakeNode {
  readonly context: FakeContext;
  readonly port = Object.assign(new EventTarget(), { start: (): void => undefined, close: (): void => undefined });
  constructor(context: FakeContext) {
    super();
    if (context.modules.length === 0) throw new DOMException('no such processor', 'InvalidStateError');
    this.context = context;
    captures.push(this);
  }
}

const REPLACED: Readonly<Record<string, unknown>> = {
  AudioContext: FakeContext,
  AudioWorkletNode: FakeCapture,
  AudioWorkletProcessor: class {
    readonly port = new EventTarget();
  },
  registerProcessor: (): void => undefined,
  navigator: { mediaDevices: { getUserMedia: (): Promise<FakeStream> => { const stream = new FakeStream(); streams.push(stream); return Promise.resolve(stream); } } },
};

async function inBrowser(work: () => Promise<void>): Promise<void> {
  const before: [string, PropertyDescriptor | undefined][] = Object.keys(REPLACED).map((name: string): [string, PropertyDescriptor | undefined] => [name, Object.getOwnPropertyDescriptor(globalThis, name)]);
  for (const [name, value] of Object.entries(REPLACED)) Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
  try {
    await work();
  } finally {
    for (const [name, descriptor] of before) {
      if (descriptor === undefined) Reflect.deleteProperty(globalThis, name);
      else Object.defineProperty(globalThis, name, descriptor);
    }
  }
}

void test('a browser that refuses to mix sample rates can still talk: the microphone is read at the rate of the device', (): Promise<void> => inBrowser(async (): Promise<void> => {
  const audio: VoiceAudio = voiceAudio(controls);
  await audio.enable();
  const sent: string[] = [];
  await audio.start((packet: string): void => {
    sent.push(packet);
  });
  assert.deepEqual(contexts.map((context: FakeContext): number => context.sampleRate), [16000, DEVICE_RATE]);
  const capture: FakeCapture = captures[0] ?? assert.fail('nothing listens to the microphone');
  assert.equal(capture.context.sampleRate, DEVICE_RATE);
  capture.port.dispatchEvent(new MessageEvent('message', { data: Uint8Array.of(1, 2, 3) }));
  assert.deepEqual(sent, [btoa('\u0001\u0002\u0003')]);
  audio.stop();
  assert.equal(streams[0]?.live, 0);
  await audio.start((): void => undefined);
  assert.equal(contexts.length, 2);
  audio.close();
  assert.deepEqual(contexts.map((context: FakeContext): string => context.state), ['closed', 'closed']);
}));

void test('only a refused or missing microphone is blamed on the microphone', (): void => {
  assert.ok(microphoneRefused(new DOMException('no', 'NotAllowedError')));
  assert.ok(microphoneRefused(new DOMException('none', 'NotFoundError')));
  assert.ok(!microphoneRefused(new DOMException('rates', 'NotSupportedError')));
  assert.ok(!microphoneRefused('no'));
});
