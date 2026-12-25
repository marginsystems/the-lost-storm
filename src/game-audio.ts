import { createLifePlayback, type LifePlayback } from './life-audio.ts';
import { channelSound, cuesForCoins, cuesForEvent, cuesForRoadBolt, cuesForUi, skillSoundIds, talkVoiceIds, warmSoundIds, zoneVoiceIds } from '../sim/audio.ts';
import { lavaStepGround } from './render/lava-steps.ts';
import type { SoundCue } from '../sim/audio.ts';
import type { AudioDef, UiAction, ZoneAmbience } from '../sim/content/audio.ts';
import { loadAudio } from '../sim/content/audio.ts';
import type { Content, LineDef, SkillDef } from '../sim/content/types.ts';
import type { Vec2 } from '../sim/math.ts';
import type { World, WorldEvent } from '../sim/world/types.ts';
import type { Bed, BedChange, Beds } from './audio/beds.ts';
import { createBeds, LOBBY_BED, playBedChange } from './audio/beds.ts';
import type { CuePlayer, HeldSounds, SoundTicket } from './audio/held.ts';
import { createHeldSounds, playChannelled } from './audio/held.ts';
import type { Listener } from './audio/listener.ts';
import { createListener, createSpotter, locateNear } from './audio/listener.ts';
import { readAssetBase } from './audio/manifest.ts';
import type { Placement } from './audio/mix.ts';
import { CENTRE } from './audio/mix.ts';
import type { SpeechHeard, Spot } from './audio/speech-mix.ts';
import { speechPlacement } from './audio/speech-mix.ts';
import type { AudioControls } from './audio/settings.ts';
import { browserSettingsStorage, createSettingsStore } from './audio/settings.ts';
import { SOUND_BUDGETS } from './audio/sound-budget.ts';
import type { AudioSystem, StingerLocator, Trigger } from './audio/system.ts';
import { createAudioSystem } from './audio/system.ts';
import { unlockOnInput } from './audio/unlock.ts';
import type { QualityName } from './mobile/quality.ts';
import { bookVoiceIds } from './opening/page-voice.ts';
import type { IsoCamera } from './render/iso-camera.ts';
import type { VoicePlayer } from './voice.ts';

export const GAME_AUDIO = {
  soundLogLength: 300,
  millisecondsPerSecond: 1000,
} as const;

export interface GameAudioDeps {
  readonly content: Content;
  readonly world: World;
  readonly camera: IsoCamera;
  readonly canvas: HTMLCanvasElement;
  readonly assetBase: unknown;
  readonly quality: QualityName;
  readonly logSounds: boolean;
}

export interface GameAudio {
  readonly lifePlayback: LifePlayback;
  readonly controls: AudioControls;
  readonly audio: AudioSystem;
  readonly sounds: Trigger[];
  readonly voice: VoicePlayer;
  readonly playEvent: (event: WorldEvent) => void;
  readonly updateAudio: (dt: number) => void;
  readonly releaseHeld: () => void;
  readonly playUi: (action: UiAction) => void;
  readonly playCoins: (gained: boolean) => void;
  readonly playRoadBolt: (at: Vec2) => void;
  readonly startZoneAmbience: () => void;
  readonly lobbyBed: (shown: boolean) => void;
  readonly quietBeds: () => void;
  readonly hushBeds: () => void;
  readonly unlockAudio: () => void;
  readonly speakAt: (clip: ArrayBuffer, heard: SpeechHeard) => Promise<void>;
}

export function createGameAudio(deps: GameAudioDeps): GameAudio {
  const { content, world, camera, canvas } = deps;
  const audioDef: AudioDef = loadAudio(content);
  const controls: AudioControls = createSettingsStore(browserSettingsStorage());
  const audio: AudioSystem = createAudioSystem({
    base: readAssetBase(deps.assetBase),
    budget: SOUND_BUDGETS[deps.quality],
    controls,
    random: Math.random,
    clock: (): number => performance.now() / GAME_AUDIO.millisecondsPerSecond,
  });
  audio.warm(warmSoundIds(audioDef), bookVoiceIds(content.books.values(), content.lines));
  let warmedZone: string = world.zone.id;
  audio.warmVoicesFirst(zoneVoiceIds(content, world.zone));
  const spot: (position: Vec2) => Spot = createSpotter(camera, canvas, (): Vec2 => world.player.pos);
  const listener: Listener = createListener(spot);
  const placed = (cue: SoundCue): Placement | null => (cue.position === null ? CENTRE : listener(cue.position, cue.reach));
  const cuePlayer: CuePlayer = {
    play(cue: SoundCue): void {
      const place: Placement | null = placed(cue);
      if (place !== null) audio.play(cue, place);
    },
    hold(cue: SoundCue): SoundTicket | null {
      const place: Placement | null = placed(cue);
      return place === null ? null : audio.playHeld(cue, place);
    },
  };
  const lifePlayback: LifePlayback = createLifePlayback(audioDef, cuePlayer);
  const playCues = (cues: readonly SoundCue[]): void => {
    for (const cue of cues) cuePlayer.play(cue);
  };
  const held: HeldSounds = createHeldSounds();
  const playEvent = (event: WorldEvent): void => {
    if (event.type === 'zone_changed') lifePlayback.stopGate();
    if (event.type === 'zone_changed' && world.zone.id !== warmedZone) {
      warmedZone = world.zone.id;
      audio.warmVoicesFirst(zoneVoiceIds(content, world.zone));
    } else if (event.type === 'dialogue_line') {
      const upcoming: readonly string[] = talkVoiceIds(world);
      if (upcoming.length > 0) audio.warmVoicesFirst(upcoming);
    }
    playChannelled(held, channelSound(event), cuesForEvent(audioDef, world, event, lavaStepGround), cuePlayer);
  };
  let warmedBar: readonly (SkillDef | null)[] | null = null;
  const updateAudio = (dt: number): void => {
    const bar: readonly (SkillDef | null)[] = world.player.skills;
    if (bar !== warmedBar) audio.warmFirst(skillSoundIds(audioDef, content.skills, bar.filter((skill: SkillDef | null): skill is SkillDef => skill !== null)));
    warmedBar = bar;
    if (world.zone.id !== warmedZone) {
      warmedZone = world.zone.id;
      audio.warmVoicesFirst(zoneVoiceIds(content, world.zone));
    }
    audio.update(dt);
  };
  const releaseHeld = (): void => {
    lifePlayback.stopGate();
    held.releaseAll();
  };
  const playUi = (action: UiAction): void => playCues(cuesForUi(audioDef, action));
  const playCoins = (gained: boolean): void => playCues(cuesForCoins(audioDef, gained));
  const playRoadBolt = (at: Vec2): void => playCues(cuesForRoadBolt(audioDef, at));
  const beds: Beds = createBeds((): number => performance.now() / GAME_AUDIO.millisecondsPerSecond);
  const locate: StingerLocator = locateNear(listener, (): World => world);
  const ambienceOf = (bed: Bed): ZoneAmbience | undefined => (bed.kind === 'lobby' ? audioDef.lobby : audioDef.ambience.get(bed.zone));
  const apply = (change: BedChange | null): void => playBedChange(audio, change, ambienceOf, locate);
  const startZoneAmbience = (): void => apply(beds.want({ kind: 'zone', zone: world.zone.id }));
  const lobbyBed = (shown: boolean): void => apply(shown ? beds.want(LOBBY_BED) : beds.hush());
  const quietBeds = (): void => apply(beds.want(null));
  const hushBeds = (): void => apply(beds.hush());
  const unlockAudio = (): void => {
    audio.unlock();
    apply(beds.unlock());
  };
  unlockOnInput(window, unlockAudio, (): boolean => audio.running);
  const sounds: Trigger[] = [];
  if (deps.logSounds) {
    audio.onTrigger((trigger: Trigger): void => {
      sounds.push(trigger);
      if (sounds.length > GAME_AUDIO.soundLogLength) sounds.shift();
    });
  }
  const voice: VoicePlayer = {
    play(line: LineDef): Promise<void> {
      return audio.playVoice(line.speaker, line.id, 'bark').catch((): void => undefined);
    },
    talk(line: LineDef): Promise<void> {
      return audio.playVoice(line.speaker, line.id, 'talk').catch((): void => undefined);
    },
    hushTalk(): void {
      audio.stopTalk();
    },
  };
  const speakAt = (clip: ArrayBuffer, heard: SpeechHeard): Promise<void> => {
    const place: Placement | null = speechPlacement(heard, spot);
    return place === null ? Promise.resolve() : audio.playSpoken(clip, place).catch((): void => undefined);
  };
  return { lifePlayback, controls, audio, sounds, voice, playEvent, updateAudio, releaseHeld, playUi, playCoins, playRoadBolt, startZoneAmbience, lobbyBed, quietBeds, hushBeds, unlockAudio, speakAt };
}
