import { filteredBuffer, takeFilter } from './take-filter.ts';
import { createMixer } from './soundstage.ts';
import { createEcho, type EchoChain } from './echo.ts';
import type { SoundCue } from '../../sim/audio.ts';
import type { ZoneAmbience } from '../../sim/content/audio.ts';
import { AMBIENCE_BED, createAmbienceBed, type AmbienceBed, type StingerLocator } from './ambience-bed.ts';
import type { Graph } from './graph.ts';
import { speakClip } from './voice-speak.ts';
import { createBufferLoader, PLAY_LOAD, WARM_LOAD, type BufferLoader, type LoadOptions } from './buffers.ts';
import { createBufferCache, type BufferCache } from './cache.ts';
import { createTicket, type SoundTicket } from './held.ts';
import { createLoadHealth, type LoadHealth } from './load-health.ts';
import { createManifestLoader, type ManifestLoader } from './manifest-loader.ts';
import type { AssetManifest } from './manifest.ts';
import { playPlaced } from './spoken.ts';
import { type Placement } from './mix.ts';
import type { AudioControls, AudioSettings } from './settings.ts';
import { createRepeatSoftener, createVariantBag, chooseTake, pitchRate, startOffset, volumeScale, type RepeatSoftener, type VariantBag } from './variation.ts';
import { createVoiceLines, type SpeechSample, type SpokenClip, type VoiceKind, type VoiceLines } from './voice-lines.ts';
import { createVoiceHold, type VoiceHold } from './voice-hold.ts';
import { createVoiceLimiter, type VoiceLimiter } from './voices.ts';
import { measureVoice, voiceGain, type VoiceMeasure } from './loudness.ts';
import { createAssetWarmer, type AssetWarmer } from './warm-queue.ts';
import { createCachedIdleQueue, type IdleQueue } from './idle-queue.ts';
import { createSoundDecoder, foldOffline, offlineAt, type SoundBudget, type SoundDecoder } from './sound-budget.ts';
import { createDuckHold, VOICE_BUS, type DuckHold } from './voice-bus.ts';

const SYSTEM = {
  bytesPerSample: 4,
  latePlaySeconds: 0.75,
  failedRetrySeconds: 5,
  duckLevel: 0.6,
  duckAttack: 0.06,
  duckRelease: 0.35,
  settingsSmoothing: 0.03,
  muffleOpenHz: 20000,
  muffleClosedHz: 700,
  muffleSmoothing: 0.5,
  manifestRetrySeconds: 10,
  manifestTimeoutMs: 8000,
  soundTimeoutMs: 20000,
  warmLanes: 4,
  warmFill: 0.75,
  echoSpeaker: 'echo',
  measureIdleMs: 2000,
  ...AMBIENCE_BED,
} as const;

export interface Trigger {
  readonly sound: string;
  readonly time: number;
  readonly volume: number;
  readonly gain: number;
  readonly pan: number;
}

export type { StingerLocator };

export interface AudioSystem {
  readonly configured: boolean;
  readonly health: LoadHealth;
  readonly running: boolean;
  unlock(): void;
  play(cue: SoundCue, place: Placement): void;
  playHeld(cue: SoundCue, place: Placement): SoundTicket;
  playVoice(speaker: string, clipId: string, kind: VoiceKind): Promise<void>;
  playEcho(audio: ArrayBuffer): Promise<void>;
  playSpoken(audio: ArrayBuffer, place: Placement): Promise<void>;
  warm(ids: readonly string[], voices: readonly string[]): void;
  warmFirst(ids: readonly string[]): void;
  warmVoicesFirst(ids: readonly string[]): void;
  stopVoice(): void;
  stopTalk(): void;
  speechLevel(speaker: string, kind: VoiceKind): number | null;
  speechSample(speaker: string, kind: VoiceKind, clipId: string): SpeechSample | null;
  speaking(): readonly string[];
  startAmbience(zone: ZoneAmbience, locate: StingerLocator, fadeIn: number, fadeOut: number): void;
  stopAmbience(fadeOut: number): void;
  update(dt: number): void;
  setMuffled(on: boolean): void;
  setHeld(on: boolean): void;
  onTrigger(listener: (trigger: Trigger) => void): void;
}

export interface AudioOptions {
  readonly base: string | null;
  readonly budget: SoundBudget;
  readonly controls: AudioControls;
  readonly random: () => number;
  readonly clock: () => number;
}

type Bus = 'effects' | 'ambience';

function fadeHeld(context: AudioContext, source: AudioBufferSourceNode, gain: GainNode, seconds: number): void {
  const now: number = context.currentTime;
  const level: number = gain.gain.value;
  gain.gain.cancelScheduledValues(now);
  gain.gain.setValueAtTime(level, now);
  gain.gain.linearRampToValueAtTime(0, now + seconds);
  try {
    source.stop(now + seconds);
  } catch {
    return;
  }
}

function whenIdle(work: () => void): void {
  if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(work, { timeout: SYSTEM.measureIdleMs });
  else window.setTimeout(work, SYSTEM.measureIdleMs);
}

function connectSource(source: AudioBufferSourceNode, volume: number, pan: number, bus: AudioNode, current: Graph, onEnd: () => void): GainNode {
  const gain: GainNode = current.context.createGain();
  gain.gain.value = volume;
  const panner: StereoPannerNode = current.context.createStereoPanner();
  panner.pan.value = pan;
  source.connect(gain);
  gain.connect(panner);
  panner.connect(bus);
  source.addEventListener('ended', (): void => {
    source.disconnect();
    gain.disconnect();
    panner.disconnect();
    onEnd();
  });
  return gain;
}

export function createAudioSystem(options: AudioOptions): AudioSystem {
  const { base, budget, controls, random, clock } = options;
  const limiter: VoiceLimiter = createVoiceLimiter(clock);
  const cache: BufferCache<AudioBuffer> = createBufferCache<AudioBuffer>(budget.cacheBytes, (buffer: AudioBuffer): number => buffer.length * buffer.numberOfChannels * SYSTEM.bytesPerSample);
  const variants: VariantBag = createVariantBag(random);
  const repeats: RepeatSoftener = createRepeatSoftener();
  const listeners: ((trigger: Trigger) => void)[] = [];
  const health: LoadHealth = createLoadHealth();
  const hold: VoiceHold = createVoiceHold();
  const loader: ManifestLoader = createManifestLoader({
    base,
    clock,
    retrySeconds: SYSTEM.manifestRetrySeconds,
    timeoutMs: SYSTEM.manifestTimeoutMs,
    fetchJson: async (url: string, signal: AbortSignal): Promise<unknown> => {
      const response: Response = await fetch(url, { signal });
      if (!response.ok) throw new Error(`${response.status}`);
      const data: unknown = await response.json();
      return data;
    },
  });
  let graph: Graph | null = null;
  let decoder: SoundDecoder | null = null;
  let muffled: boolean = false;
  let pageHeld: boolean = false;
  const syncRunning = (context: AudioContext): void => {
    const action: Promise<void> = document.hidden || pageHeld ? context.suspend() : context.resume();
    action.catch((): void => undefined);
  };
  const duckHold: DuckHold = createDuckHold(VOICE_BUS.duckHoldSeconds);
  let echoes: number = 0;

  const report = (cue: SoundCue, place: Placement): void => {
    const trigger: Trigger = { sound: cue.sound, time: clock(), volume: cue.volume, gain: place.gain, pan: place.pan };
    for (const listener of listeners) listener(trigger);
  };

  const applySettings = (settings: AudioSettings): void => {
    if (graph === null) return;
    const now: number = graph.context.currentTime;
    const ducked: number = duckHold.ducked ? SYSTEM.duckLevel : 1;
    graph.master.gain.setTargetAtTime(settings.muted ? 0 : settings.volumes.master, now, SYSTEM.settingsSmoothing);
    graph.effects.gain.setTargetAtTime(settings.volumes.effects * ducked, now, duckHold.ducked ? SYSTEM.duckAttack : SYSTEM.duckRelease);
    graph.ambience.gain.setTargetAtTime(settings.volumes.ambience * ducked, now, duckHold.ducked ? SYSTEM.duckAttack : SYSTEM.duckRelease);
    graph.voice.gain.setTargetAtTime(settings.volumes.voice, now, SYSTEM.settingsSmoothing);
  };

  controls.subscribe(applySettings);

  const running = (): boolean => graph?.context.state === 'running';
  const buffers: BufferLoader<AudioBuffer> = createBufferLoader<AudioBuffer>({
    base,
    clock,
    cache,
    failedRetrySeconds: SYSTEM.failedRetrySeconds,
    timeoutMs: SYSTEM.soundTimeoutMs,
    ready: running,
    fetchBytes: async (url: string, signal: AbortSignal): Promise<ArrayBuffer> => {
      const response: Response = await fetch(url, { signal });
      if (!response.ok) throw new Error(`${response.status}`);
      return response.arrayBuffer();
    },
    decode: (bytes: ArrayBuffer, how: LoadOptions): Promise<AudioBuffer> => (decoder === null ? Promise.reject(new Error('no audio graph')) : decoder(bytes, how.keep ? 'effect' : 'loop')),
    onOutcome: (ok: boolean): void => health.note(ok),
  });
  const load = (path: string, how: LoadOptions = PLAY_LOAD): Promise<AudioBuffer | null> => buffers.load(path, how);

  const waitForClock = (context: AudioContext, signal: AbortSignal): Promise<void> =>
    new Promise<void>((resolve: () => void): void => {
      const changed = (): void => {
        if (!signal.aborted && !running()) return;
        signal.removeEventListener('abort', changed);
        context.removeEventListener('statechange', changed);
        resolve();
      };
      context.addEventListener('statechange', changed);
      signal.addEventListener('abort', changed);
      changed();
    });

  const loadForPlayback = async (path: string, limit: AbortSignal | number): Promise<AudioBuffer | null> => {
    const current: Graph | null = graph;
    if (current === null || (typeof limit === 'number' ? clock() >= limit : limit.aborted)) return null;
    if (running()) {
      const buffer: AudioBuffer | null = await load(path);
      if (running()) return buffer;
    }
    const signal: AbortSignal = typeof limit === 'number' ? AbortSignal.timeout(Math.max(0, Math.ceil((limit - clock()) * SYSTEM.msPerSecond))) : limit;
    await waitForClock(current.context, signal);
    return loadForPlayback(path, signal);
  };

  const playOn = async (bus: Bus, cue: SoundCue, place: Placement, ticket: SoundTicket | null): Promise<void> => {
    const drop = (): void => {
      limiter.end(cue.sound);
      ticket?.finish();
    };
    const current: Graph | null = graph;
    if (current === null) {
      drop();
      return;
    }
    const asked: number = clock();
    if (loader.current() === null) await loader.ready();
    const banks = loader.current()?.sfx;
    const chosen = banks === undefined ? null : chooseTake(variants, banks, cue.sound, cue.alternates, (candidate: string): boolean => cache.has(candidate), asked);
    if (chosen === null) {
      drop();
      return;
    }
    if (chosen.warm !== null) void load(chosen.warm, PLAY_LOAD);
    if (pageHeld || document.hidden) {
      drop();
      return;
    }
    const buffer: AudioBuffer | null = await loadForPlayback(chosen.play, asked + SYSTEM.latePlaySeconds);
    if (buffer === null || clock() - asked > SYSTEM.latePlaySeconds || ticket?.stopped === true || current.context.state !== 'running') {
      drop();
      return;
    }
    const source: AudioBufferSourceNode = current.context.createBufferSource();
    const filter = takeFilter(cue, banks, chosen.play);
    source.buffer = filter === undefined ? buffer : filteredBuffer(current.context, cache, chosen.play, buffer, filter.lowpassHz);
    source.playbackRate.value = pitchRate(random, cue.pitch);
    const level: number = cue.volume * place.gain * repeats.scale(cue.sound, clock(), cue.repeat) * volumeScale(random, cue.volumeJitter) * (filter?.gain ?? 1);
    const input: AudioNode = bus === 'effects' ? current.stage.effect(cue.sound) : current.stage.atmosphere;
    const gain: GainNode = connectSource(source, level, place.pan, input, current, drop);
    source.start(0, startOffset(random, cue.startOffset, buffer.duration));
    let deadline: number = Infinity;
    ticket?.begin((seconds: number): void => {
      const end: number = current.context.currentTime + seconds;
      if (end >= deadline) return;
      deadline = end;
      fadeHeld(current.context, source, gain, seconds);
    });
  };

  const trigger = (bus: Bus, cue: SoundCue, place: Placement, ticket: SoundTicket | null = null): void => {
    ensureManifest();
    if (!limiter.tryStart(cue.sound, cue.maxVoices, cue.cooldown)) {
      ticket?.finish();
      return;
    }
    report(cue, place);
    playOn(bus, cue, place, ticket).catch((): void => {
      limiter.end(cue.sound);
      ticket?.finish();
    });
  };

  const duck = (delta: number): void => {
    if (duckHold.change(delta)) applySettings(controls.get());
  };

  const ambience: AmbienceBed = createAmbienceBed({ graph: (): Graph | null => graph, loader, load, random, trigger: (cue: SoundCue, place: Placement): void => trigger('ambience', cue, place) });

  const ensureManifest = (): void => {
    if (graph !== null) loader.ensure();
  };

  const measured: WeakMap<AudioBuffer, VoiceMeasure> = new WeakMap<AudioBuffer, VoiceMeasure>();
  const measureOf = (buffer: AudioBuffer): VoiceMeasure => {
    const known: VoiceMeasure | undefined = measured.get(buffer);
    if (known !== undefined) return known;
    const channels: Float32Array[] = Array.from({ length: buffer.numberOfChannels }, (_: unknown, index: number): Float32Array => buffer.getChannelData(index));
    const fresh: VoiceMeasure = measureVoice(channels, buffer.sampleRate);
    measured.set(buffer, fresh);
    return fresh;
  };
  const measureLater: IdleQueue<string> = createCachedIdleQueue<AudioBuffer>(
    cache,
    (buffer: AudioBuffer): void => {
      measureOf(buffer);
    },
    (buffer: AudioBuffer): boolean => measured.has(buffer),
    whenIdle,
  );

  const warmer: AssetWarmer = createAssetWarmer<AudioBuffer>({
    lanes: SYSTEM.warmLanes,
    ready: running,
    full: (): boolean => cache.bytes >= budget.cacheBytes * SYSTEM.warmFill,
    manifest: (): AssetManifest | null => (graph === null ? null : loader.current()),
    load: (path: string): Promise<AudioBuffer | null> => load(path, WARM_LOAD),
    voiceLoaded: (path: string): void => measureLater.add(path),
  });


  const lines: VoiceLines = createVoiceLines<AudioBuffer>({
    find: async (clipId: string): Promise<string | null> => {
      ensureManifest();
      if (graph === null) return null;
      if (loader.current() === null) await loader.ready();
      return loader.current()?.voice.get(clipId) ?? null;
    },
    load: loadForPlayback,
    play: (buffer: AudioBuffer): SpokenClip => {
      const current: Graph | null = graph;
      if (current?.context.state !== 'running') return { spoken: Promise.resolve(), ended: Promise.resolve(), fadeOut: (): void => undefined };
      return speakClip(buffer, current, measureOf(buffer), duck);
    },
    wait: (seconds: number): Promise<void> =>
      new Promise<void>((resolve: () => void): void => {
        window.setTimeout(resolve, seconds * SYSTEM.msPerSecond);
      }),
  });

  loader.onFailed((): void => health.note(false));
  loader.onLoaded((): void => {
    health.note(true);
    ambience.retryLoops();
    warmer.start();
  });

  return {
    configured: base !== null,
    health,
    get running(): boolean {
      return base === null || running();
    },
    unlock(): void {
      if (base === null) return;
      if (graph !== null) {
        if (graph.context.state === 'suspended' && !document.hidden && !pageHeld) graph.context.resume().catch((): void => undefined);
        return;
      }
      try {
        const context: AudioContext = new AudioContext();
        const cutoff: number = muffled ? SYSTEM.muffleClosedHz : SYSTEM.muffleOpenHz;
        graph = { context, ...createMixer(context, cutoff, controls.get()) };
        decoder = createSoundDecoder({ budget, playing: context, atRate: offlineAt, fold: foldOffline });
        applySettings(controls.get());
        context.addEventListener('statechange', (): void => {
          if (!running()) return;
          warmer.start();
          ambience.retryLoops();
        });
        syncRunning(context);
        document.addEventListener('visibilitychange', (): void => syncRunning(context));
        loader.ensure();
        if (running()) warmer.start();
      } catch {
        graph = null;
      }
    },
    play(cue: SoundCue, place: Placement): void {
      if (hold.offer(cue, place, clock(), echoes > 0 || lines.anySpeaking())) trigger('effects', cue, place);
    },
    playHeld(cue: SoundCue, place: Placement): SoundTicket {
      const ticket: SoundTicket = createTicket();
      trigger('effects', cue, place, ticket);
      return ticket;
    },
    playVoice(speaker: string, clipId: string, kind: VoiceKind): Promise<void> {
      return kind === 'talk' ? lines.talk(speaker, clipId) : lines.say(speaker, clipId);
    },
    async playEcho(audio: ArrayBuffer): Promise<void> {
      const current: Graph | null = graph;
      if (current === null) return;
      let buffer: AudioBuffer;
      try {
        buffer = await current.context.decodeAudioData(audio.slice(0));
      } catch {
        return;
      }
      const echo: EchoChain = createEcho(current.context, current.voice);
      const level: GainNode = current.context.createGain();
      level.gain.value = voiceGain(measureOf(buffer));
      level.connect(echo.input);
      const source: AudioBufferSourceNode = current.context.createBufferSource();
      source.buffer = buffer;
      source.connect(level);
      duck(1);
      echoes += 1;
      await new Promise<void>((resolve: () => void): void => {
        source.addEventListener('ended', (): void => {
          window.setTimeout((): void => {
            duck(-1);
            echoes -= 1;
            resolve();
          }, echo.held * SYSTEM.msPerSecond);
          window.setTimeout((): void => {
            source.disconnect();
            level.disconnect();
            echo.release();
          }, echo.tail * SYSTEM.msPerSecond);
        });
        source.start();
      });
    },
    playSpoken(audio: ArrayBuffer, place: Placement): Promise<void> {
      return graph === null ? Promise.resolve() : playPlaced({ context: graph.context, bus: graph.voice, gainOf: (buffer: AudioBuffer): number => voiceGain(measureOf(buffer)), duck }, audio, place);
    },
    warm(ids: readonly string[], voices: readonly string[]): void {
      warmer.warm(ids, voices);
    },
    warmFirst(ids: readonly string[]): void {
      warmer.first(ids);
    },
    warmVoicesFirst(ids: readonly string[]): void {
      warmer.voicesFirst(ids);
    },
    stopVoice(): void {
      lines.hush();
      if (duckHold.releaseNow()) applySettings(controls.get());
    },
    stopTalk(): void {
      lines.hushTalk();
      if (duckHold.releaseNow()) applySettings(controls.get());
    },
    speechLevel(speaker: string, kind: VoiceKind): number | null {
      return lines.speechLevel(speaker, kind);
    },
    speechSample(speaker: string, kind: VoiceKind, clipId: string): SpeechSample | null {
      return lines.speechSample(speaker, kind, clipId);
    },
    speaking(): readonly string[] {
      return echoes > 0 ? [...lines.speaking(), SYSTEM.echoSpeaker] : lines.speaking();
    },
    startAmbience(zone: ZoneAmbience, locate: StingerLocator, fadeIn: number, fadeOut: number): void {
      this.stopAmbience(fadeOut);
      ambience.start(zone, locate, fadeIn);
    },
    stopAmbience(fadeOut: number): void {
      ambience.stop(fadeOut);
    },
    setMuffled(on: boolean): void {
      if (on === muffled) return;
      muffled = on;
      if (graph === null) return;
      graph.muffle.frequency.setTargetAtTime(on ? SYSTEM.muffleClosedHz : SYSTEM.muffleOpenHz, graph.context.currentTime, SYSTEM.muffleSmoothing);
    },
    setHeld(on: boolean): void {
      if (on === pageHeld) return;
      pageHeld = on;
      if (graph !== null) syncRunning(graph.context);
    },
    update(dt: number): void {
      ensureManifest();
      if (duckHold.step(dt)) applySettings(controls.get());
      if (hold.waiting() > 0) {
        for (const held of hold.release(clock(), echoes > 0 || lines.anySpeaking())) trigger('effects', held.cue, held.place);
      }
      ambience.step(dt);
    },
    onTrigger(listener: (trigger: Trigger) => void): void {
      listeners.push(listener);
    },
  };
}
