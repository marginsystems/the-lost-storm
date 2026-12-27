import type { Bone, Object3D, OrthographicCamera, Scene, SkinnedMesh } from 'three';
import { DirectionalLight, Group, Quaternion, Vector3 } from 'three';
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { Content, NpcDef } from '../../sim/content/types.ts';
import { lookOf, type Look } from '../../sim/wear.ts';
import type { SpeakerCue, SpeakerStudio } from '../hud/dialogue-portrait.ts';
import type { AudioSystem } from '../audio/system.ts';
import { easeSpeech, STILL_LIPS, type SpeechPose } from '../audio/speech-shapes.ts';
import type { SpeechSample, VoiceKind } from '../audio/voice-lines.ts';
import type { CharacterLibrary, Dresser, LoadedRig, RigInstance } from './character-loader.ts';
import { hasWear, instantiateRig, loadNeeds } from './character-loader.ts';
import { figureNeeds } from './item-pictures-start.ts';
import type { StudioFigure, StudioPreview, ThumbnailStudio } from './item-thumbnails.ts';
import { createSpeakerFace, type SpeakerFace } from './speaker-face.ts';
import { skinnedMeshes } from './wearables.ts';

const SHOT = {
  man: { center: 1.637, extent: 0.223 },
  woman: { center: 1.594, extent: 0.216 },
  forward: 0.024,
  rim: { x: 2, y: 3, z: -3, intensity: 2.2 },
  yaw: 0.17, gaze: 0.042, glanceRate: 1.25,
  tilt: 0.016, nod: 0.071, breathing: 1.94,
  syllable: 0.083, phrase: 0.35, emphasis: 0.64,
  idleRate: 0.58, ms: 1000,
} as const;

interface Models {
  readonly loader: GLTFLoader;
  readonly library: CharacterLibrary;
  readonly dresser: Dresser;
}

function frameSpeaker(rig: RigInstance, camera: OrthographicCamera, frame: keyof Pick<typeof SHOT, 'man' | 'woman'>): void {
  const { center, extent } = SHOT[frame];
  const half: number = extent * rig.def.scale;
  camera.left = -half;
  camera.bottom = -half;
  camera.right = half;
  camera.top = half;
  camera.updateProjectionMatrix();
  const mesh: SkinnedMesh | undefined = skinnedMeshes(rig.model)[0];
  const head: Object3D | undefined = mesh?.skeleton.bones.find((bone: Bone): boolean => bone.name === rig.def.bodyParts['head']?.[0]);
  const target: Vector3 = rig.model.localToWorld(new Vector3(0, center, SHOT.forward));
  const rest: Quaternion = new Quaternion();
  head?.getWorldQuaternion(rest);
  head?.worldToLocal(target);
  rig.mixer.clipAction(rig.clips.unarmed?.idle ?? rig.clips.idle).play();
  rig.mixer.update(0);
  if (head !== undefined) {
    rig.root.quaternion.copy(rest).multiply(head.getWorldQuaternion(new Quaternion()).invert());
    head.localToWorld(target);
  }
  rig.root.position.sub(target);
}

function sit(scene: Scene, camera: OrthographicCamera, speaker: NpcDef, look: Look, loaded: LoadedRig, library: CharacterLibrary, mouth: SpeakerCue): StudioFigure {
  const rig: RigInstance = instantiateRig(loaded, library, { tint: speaker.tint, glow: speaker.color, ghost: null, feather: true });
  const frame = rig.def.frame === 'woman' ? 'woman' : 'man';
  const pivot: Group = new Group();
  const rim: DirectionalLight = new DirectionalLight(speaker.color, SHOT.rim.intensity);
  rim.position.set(SHOT.rim.x, SHOT.rim.y, SHOT.rim.z);
  rig.setWear(look.wearables, look.hidden);
  frameSpeaker(rig, camera, frame);
  const face: SpeakerFace = createSpeakerFace(rig.model, frame);
  pivot.add(rig.root);
  scene.add(pivot, rim);
  let seconds: number = 0;
  let pose: SpeechPose = STILL_LIPS;
  let syllable = 0;
  let phrase = 0;
  return {
    step(dt: number): void {
      seconds += dt;
      const goal = mouth();
      pose = easeSpeech(pose, typeof goal === 'number' ? { ...STILL_LIPS, open: goal } : goal, dt);
      const lean: number = Math.sin(seconds * SHOT.breathing) * SHOT.tilt;
      syllable = goal === null || dt <= 0 ? 0 : pose.open + (syllable - pose.open) * Math.exp(-dt / SHOT.syllable);
      phrase = goal === null || dt <= 0 ? 0 : syllable + (phrase - syllable) * Math.exp(-dt / SHOT.phrase);
      const nod = (syllable - phrase * SHOT.emphasis) * SHOT.nod;
      const turn: number = SHOT.yaw + Math.sin(seconds * SHOT.glanceRate) * SHOT.gaze;
      pivot.rotation.set(lean + nod, turn, lean);
      rig.mixer.update(dt * SHOT.idleRate);
      face.update(dt === 0 ? 0 : seconds * SHOT.ms, pose);
    },
    dispose(): void {
      pivot.removeFromParent();
      rim.removeFromParent();
      face.dispose();
      rig.dispose();
    },
  };
}

export function createSpeakerStudio(content: Content, { library, loader, dresser }: Models, preview: ThumbnailStudio['preview'], audio: Pick<AudioSystem, 'speechSample'>): SpeakerStudio {
  return {
    sample: (id: string, kind: VoiceKind, clipId: string): SpeechSample | null => audio.speechSample(id, kind, clipId),
    async mount(speaker: NpcDef, mouth: SpeakerCue): Promise<StudioPreview | null> {
      const look: Look = { ...lookOf(content, speaker.rig, speaker.wear, null), held: [] };
      await loadNeeds(loader, content, dresser, library, figureNeeds(content, { rig: speaker.rig, key: speaker.id, look }));
      const loaded: LoadedRig | undefined = library.rigs.get(speaker.rig);
      if (loaded === undefined || !hasWear(library, loaded.def.frame, look.wearables, []) || (loaded.def.frame !== 'man' && loaded.def.frame !== 'woman')) return null;
      return preview((scene: Scene, camera: OrthographicCamera): StudioFigure => sit(scene, camera, speaker, look, loaded, library, mouth));
    },
  };
}
