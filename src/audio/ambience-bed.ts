import type { SoundCue } from '../../sim/audio.ts';
import type { AmbienceLoop, AmbienceStinger, Score, StingerNear, ZoneAmbience } from '../../sim/content/audio.ts';
import type { AmbienceTracker } from './ambience.ts';
import { createAmbienceTracker, runBatch } from './ambience.ts';
import type { LoadOptions } from './buffers.ts';
import { LOOP_LOAD } from './buffers.ts';
import type { Fade } from './fade.ts';
import { fadeTo, heldAt } from './fade.ts';
import type { Graph } from './graph.ts';
import type { ManifestLoader } from './manifest-loader.ts';
import type { AssetManifest } from './manifest.ts';
import type { Placement } from './mix.ts';
import { CENTRE, MIX } from './mix.ts';
import type { DueNote } from './score.ts';
import { notesBetween, scoreSounds } from './score.ts';
import { delayBetween } from './variation.ts';

export const AMBIENCE_BED = {
  msPerSecond: 1000,
  ambienceFade: 3,
  stingerPan: 0.6,
  loopRetrySeconds: 35,
  scoreLookahead: 2,
  scoreLead: 0.1,
  scoreLate: 0.25,
  bedReleasePad: 0.1,
} as const;

export type StingerLocator = (near: StingerNear) => Placement | null;

export interface AmbienceBed {
  start(zone: ZoneAmbience, locate: StingerLocator, fadeIn: number): void;
  stop(fadeOut: number): void;
  retryLoops(): void;
  step(dt: number): void;
}

export interface AmbienceBedDeps {
  readonly graph: () => Graph | null;
  readonly loader: ManifestLoader;
  readonly load: (path: string, how: LoadOptions) => Promise<AudioBuffer | null>;
  readonly random: () => number;
  readonly trigger: (cue: SoundCue, place: Placement) => void;
}

interface PendingBed {
  readonly zone: ZoneAmbience;
  readonly fadeIn: number;
}

interface Running {
  readonly source: AudioBufferSourceNode;
  readonly gain: GainNode;
}

interface BedNodes {
  readonly generation: number;
  readonly output: GainNode;
  readonly running: Running[];
  fade: Fade;
}

interface ScorePlay {
  readonly score: Score;
  readonly generation: number;
  readonly buffers: Map<string, AudioBuffer>;
  origin: number | null;
  scheduled: number;
}

interface StingerTimer {
  readonly stinger: AmbienceStinger;
  left: number;
}

const NOWHERE: StingerLocator = (): Placement | null => null;

function releaseRunning(running: Running): void {
  running.source.disconnect();
  running.gain.disconnect();
}

function applyFade(param: AudioParam, fade: Fade): void {
  param.cancelScheduledValues(fade.start);
  param.setValueAtTime(fade.from, fade.start);
  param.linearRampToValueAtTime(fade.to, fade.end);
}

export function createAmbienceBed(deps: AmbienceBedDeps): AmbienceBed {
  const { loader, random, load } = deps;
  let pending: PendingBed | null = null;
  let waitingForClock: boolean = false;
  let bed: BedNodes | null = null;
  let retryScore: boolean = false;
  let scorePlay: ScorePlay | null = null;
  let timers: StingerTimer[] = [];
  let locateStinger: StingerLocator = NOWHERE;
  const zoneLoops: AmbienceTracker<AmbienceLoop> = createAmbienceTracker<AmbienceLoop>();
  let loopRetryLeft: number = 0;

  const startLoop = async (loop: AmbienceLoop, generation: number): Promise<boolean> => {
    await loader.ready();
    const current: Graph | null = deps.graph();
    const manifest: AssetManifest | null = loader.current();
    if (current === null || !zoneLoops.current(generation)) return true;
    if (manifest === null) return false;
    const path: string | undefined = manifest.sfx.get(loop.sound)?.[0];
    if (path === undefined) return true;
    const buffer: AudioBuffer | null = await load(path, LOOP_LOAD);
    const target: BedNodes | null = bed;
    if (!zoneLoops.current(generation) || target === null || target.generation !== generation) return true;
    if (current.context.state !== 'running') {
      waitingForClock = true;
      return false;
    }
    if (buffer === null) return false;
    const source: AudioBufferSourceNode = current.context.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    const gain: GainNode = current.context.createGain();
    gain.gain.value = 0;
    gain.gain.setTargetAtTime(loop.volume, current.context.currentTime, AMBIENCE_BED.ambienceFade / 3);
    source.connect(gain);
    gain.connect(target.output);
    source.start(0, random() * buffer.duration);
    target.running.push({ source, gain });
    return true;
  };

  const loadScore = async (play: ScorePlay): Promise<void> => {
    await loader.ready();
    const manifest: AssetManifest | null = loader.current();
    if (manifest === null || scorePlay !== play) return;
    const interrupted: boolean[] = await Promise.all(
      scoreSounds(play.score).map(async (sound: string): Promise<boolean> => {
        const path: string | undefined = manifest.sfx.get(sound)?.[0];
        if (path === undefined || play.buffers.has(sound)) return false;
        const buffer: AudioBuffer | null = await load(path, LOOP_LOAD);
        if (buffer !== null) play.buffers.set(sound, buffer);
        return buffer === null && deps.graph()?.context.state !== 'running';
      }),
    );
    const current: Graph | null = deps.graph();
    if (current === null || scorePlay !== play) return;
    if (interrupted.includes(true)) {
      retryScore = true;
      return;
    }
    play.origin = current.context.currentTime + AMBIENCE_BED.scoreLead;
    play.scheduled = play.origin;
  };

  const playNote = (due: DueNote, play: ScorePlay, target: BedNodes, current: Graph): void => {
    const buffer: AudioBuffer | undefined = play.buffers.get(due.note.sound);
    if (buffer === undefined || due.time < current.context.currentTime - AMBIENCE_BED.scoreLate) return;
    const source: AudioBufferSourceNode = current.context.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = due.note.rate;
    const gain: GainNode = current.context.createGain();
    gain.gain.value = due.note.volume;
    const panner: StereoPannerNode = current.context.createStereoPanner();
    panner.pan.value = due.note.pan;
    source.connect(gain);
    gain.connect(panner);
    panner.connect(target.output);
    const running: Running = { source, gain };
    target.running.push(running);
    source.addEventListener('ended', (): void => {
      panner.disconnect();
      releaseRunning(running);
      const index: number = target.running.indexOf(running);
      if (index >= 0) target.running.splice(index, 1);
    });
    source.start(Math.max(due.time, current.context.currentTime));
  };

  const scheduleScore = (): void => {
    const play: ScorePlay | null = scorePlay;
    const current: Graph | null = deps.graph();
    const target: BedNodes | null = bed;
    if (play === null || current?.context.state !== 'running' || target === null || play.origin === null || target.generation !== play.generation) return;
    const until: number = current.context.currentTime + AMBIENCE_BED.scoreLookahead;
    for (const due of notesBetween(play.score, play.origin, play.scheduled, until)) playNote(due, play, target, current);
    play.scheduled = Math.max(play.scheduled, until);
  };

  const releaseBed = (fadeOut: number): void => {
    const leaving: BedNodes | null = bed;
    bed = null;
    scorePlay = null;
    retryScore = false;
    const current: Graph | null = deps.graph();
    if (leaving === null || current === null) return;
    const now: number = current.context.currentTime;
    leaving.fade = fadeTo(leaving.fade, now, 0, fadeOut);
    applyFade(leaving.output.gain, leaving.fade);
    const end: number = leaving.fade.end + AMBIENCE_BED.bedReleasePad;
    for (const running of leaving.running) {
      try {
        running.source.stop(end);
      } catch {
        continue;
      }
    }
    window.setTimeout((): void => {
      for (const running of leaving.running.splice(0, leaving.running.length)) releaseRunning(running);
      leaving.output.disconnect();
    }, (end - now + AMBIENCE_BED.bedReleasePad) * AMBIENCE_BED.msPerSecond);
  };

  const openBed = (zone: ZoneAmbience, generation: number, fadeIn: number): void => {
    const current: Graph | null = deps.graph();
    if (current === null) return;
    const output: GainNode = current.context.createGain();
    output.connect(current.stage.atmosphere);
    const fade: Fade = fadeTo(heldAt(0, current.context.currentTime), current.context.currentTime, 1, fadeIn);
    applyFade(output.gain, fade);
    bed = { generation, output, running: [], fade };
    if (zone.score === null) return;
    const play: ScorePlay = { score: zone.score, generation, buffers: new Map<string, AudioBuffer>(), origin: null, scheduled: 0 };
    scorePlay = play;
    loadScore(play).catch((): void => undefined);
  };

  const attemptLoops = (): void => {
    if (zoneLoops.busy()) return;
    if (deps.graph()?.context.state !== 'running') {
      waitingForClock = true;
      return;
    }
    waitingForClock = false;
    if (pending !== null) {
      openBed(pending.zone, zoneLoops.generation(), pending.fadeIn);
      pending = null;
    }
    runBatch(zoneLoops, startLoop).catch((): void => undefined);
  };

  return {
    start(zone: ZoneAmbience, locate: StingerLocator, fadeIn: number): void {
      locateStinger = locate;
      zoneLoops.start(zone.loops);
      pending = { zone, fadeIn };
      loopRetryLeft = AMBIENCE_BED.loopRetrySeconds;
      attemptLoops();
      timers = zone.stingers.map((stinger: AmbienceStinger): StingerTimer => ({ stinger, left: delayBetween(stinger.minDelay, stinger.maxDelay, random) }));
    },
    stop(fadeOut: number): void {
      pending = null;
      waitingForClock = false;
      timers = [];
      zoneLoops.stop();
      releaseBed(fadeOut);
    },
    retryLoops: attemptLoops,
    step(dt: number): void {
      if (waitingForClock) attemptLoops();
      if (retryScore && scorePlay !== null && deps.graph()?.context.state === 'running') {
        retryScore = false;
        loadScore(scorePlay).catch((): void => undefined);
      }
      scheduleScore();
      loopRetryLeft -= dt;
      if (loopRetryLeft <= 0) {
        loopRetryLeft = AMBIENCE_BED.loopRetrySeconds;
        attemptLoops();
      }
      for (const timer of timers) {
        timer.left -= dt;
        if (timer.left > 0) continue;
        timer.left = delayBetween(timer.stinger.minDelay, timer.stinger.maxDelay, random);
        const near: StingerNear | null = timer.stinger.near;
        const place: Placement | null = near === null ? { gain: CENTRE.gain, pan: (random() * 2 - 1) * AMBIENCE_BED.stingerPan } : locateStinger(near);
        if (place === null) continue;
        const cue: SoundCue = { sound: timer.stinger.sound, volume: timer.stinger.volume, maxVoices: 1, cooldown: 0, reach: near?.reach ?? MIX.farDistance, holdForVoice: 0, pitch: timer.stinger.pitch, volumeJitter: null, startOffset: 0, repeat: null, position: null };
        deps.trigger(cue, place);
      }
    },
  };
}
