import type { BufferGeometry, Mesh, Object3D, WebGLProgramParametersWithUniforms, WebGLRenderer } from 'three';
import { Float32BufferAttribute, MathUtils, MeshStandardMaterial, Vector2, Vector3 } from 'three';
import type { SpeechPose } from '../audio/speech-shapes.ts';
import { isMesh } from './rest-looks.ts';
import { createWayfarerBlink, type Blink } from './wayfarer-blink.ts';

const FACE = {
  man: { lip: 1.6225, eye: 1.6985, eyeX: 0.0338, eyeZ: 0.0815 },
  woman: { lip: 1.5848, eye: 1.656, eyeX: 0.0345, eyeZ: 0.076 },
  jaw: 0.014, retreat: 0.004, corner: 0.027, raise: 0.0025,
  front: [0.035, 0.076], side: [0.022, 0.078], chin: [0.057, 0.093],
  crease: 0.002, seam: 0.0045, lipBand: 0.012, round: 0.3, forward: 0.004, spread: 0.86,
  eyelid: { width: 0.023, height: 0.018, rim: 0.006, tuck: 0.004, depth: 0.018 },
} as const;

const LIP_UNIFORMS = `
varying vec3 vLip;
uniform vec3 uSpeech;
uniform vec2 uConsonants;
uniform vec2 uDiction;
`;

const LIP_PRESS = `
if (uConsonants.y > 0.0 && transformed.z > 0.063) {
  float rise = uSpeech.x - transformed.y;
  float weight = (1.0 - smoothstep(0.012, 0.031, abs(transformed.x))) * (1.0 - smoothstep(0.001, 0.014, abs(rise)));
  transformed.yz += vec2(rise * 0.55, 0.0018) * uConsonants.y * weight;
}
if (uDiction.x > 0.0 && transformed.z > 0.063) {
  float below = uSpeech.x - transformed.y;
  float lower = smoothstep(0.0, 0.002, below) * (1.0 - smoothstep(0.006, 0.017, below));
  float contact = lower * (1.0 - smoothstep(0.012, 0.028, abs(transformed.x)));
  transformed.yz += vec2(0.0016, -0.003) * contact * uDiction.x;
}
vLip = transformed;
#include <skinning_vertex>`;

const MOUTH_SHADE = `
if (uSpeech.y > 0.0 && vLip.z > 0.063 && abs(vLip.y - uSpeech.x) < 0.02) {
  float across = abs(vLip.x) / (0.022 - 0.006 * uSpeech.z);
  float span = max(0.0, 1.0 - across * across);
  float below = uSpeech.x + 0.0006 * uSpeech.y - 0.001 * across - vLip.y;
  float depth = (0.0125 + 0.004 * uConsonants.x - 0.002 * uDiction.x) * span * uSpeech.y;
  float edge = min(below, depth - below);
  float inside = smoothstep(-0.0007, 0.0013, edge) * smoothstep(0.0, 0.002, depth);
  float height = clamp(below / max(0.0001, depth), 0.0, 1.0);
  vec3 shade = mix(vec3(0.04, 0.013, 0.017), vec3(0.14, 0.04, 0.04), height * height);
  float teeth = uConsonants.x * (1.0 - smoothstep(0.55, 0.89, across));
  float gum = min(0.0038, depth * (0.57 + 0.28 * uDiction.x)) * (1.0 - 0.34 * across * across);
  float enamel = teeth * (1.0 - smoothstep(gum - 0.0009, gum + 0.0007, below));
  vec3 tooth = (vec3(0.34, 0.3, 0.24) + 0.18 * outgoingLight) * (1.0 - 0.44 * across) * (0.69 + 0.31 * smoothstep(0.0, 0.0018, below));
  float tongueTop = mix(0.94, 0.29, uDiction.y) + 0.88 * across * across;
  float tongue = smoothstep(tongueTop - 0.12, tongueTop + 0.09, height) * uDiction.y;
  vec3 flesh = vec3(0.29, 0.068, 0.055) * (1.0 - 0.45 * height) + outgoingLight * vec3(0.14, 0.05, 0.06);
  outgoingLight *= mix(vec3(1.0), shade, inside);
  outgoingLight += vec3(0.012, 0.002, 0.003) * inside;
  outgoingLight = mix(outgoingLight, flesh, tongue * inside);
  outgoingLight = mix(outgoingLight, tooth, enamel * inside);
}
#include <opaque_fragment>`;

function shadeMouth(mesh: Mesh, speech: Vector3, consonants: Vector2, diction: Vector2): (() => void) | null {
  const source = mesh.material;
  if (!(source instanceof MeshStandardMaterial)) return null;
  const material: MeshStandardMaterial = source.clone();
  const key: string = source.customProgramCacheKey();
  material.customProgramCacheKey = (): string => `${key}-speaking`;
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms, renderer: WebGLRenderer): void => {
    source.onBeforeCompile(shader, renderer);
    shader.uniforms['uSpeech'] = { value: speech };
    shader.uniforms['uConsonants'] = { value: consonants };
    shader.uniforms['uDiction'] = { value: diction };
    shader.vertexShader = LIP_UNIFORMS + shader.vertexShader.replace('#include <skinning_vertex>', LIP_PRESS);
    shader.fragmentShader = LIP_UNIFORMS + shader.fragmentShader.replace('#include <opaque_fragment>', MOUTH_SHADE);
  };
  mesh.material = material;
  return (): void => {
    mesh.material = source;
    material.dispose();
  };
}

interface Part {
  readonly mesh: Mesh;
  readonly rest: BufferGeometry;
  readonly geometry: BufferGeometry;
  readonly dictionary: Record<string, number> | undefined;
  readonly influences: number[] | undefined;
  readonly restore: (() => void) | null;
}

type Frame = 'man' | 'woman';
type Shape = 'jaw' | 'round' | 'close_eyes';

export interface SpeakerFace {
  update(nowMs: number, pose: SpeechPose | number, round?: number): void;
  dispose(): void;
}

function createShape(geometry: BufferGeometry, frame: Frame, shape: Shape, eye: boolean): void {
  const { eyeX, eyeZ, lip, eye: eyeY } = FACE[frame];
  const { eyelid } = FACE;
  const position = geometry.getAttribute('position');
  const normal = geometry.hasAttribute('normal') ? geometry.getAttribute('normal') : undefined;
  const delta: Float32BufferAttribute = new Float32BufferAttribute(new Float32Array(position.count * 3), 3);
  delta.name = shape;
  for (let index: number = 0; index < position.count; index += 1) {
    const x: number = position.getX(index);
    const y: number = position.getY(index);
    const z: number = position.getZ(index);
    const across: number = Math.abs(x);
    if (shape === 'close_eyes') {
      const edge: number = Math.min(eyelid.width - Math.abs(across - eyeX), eyelid.height - Math.abs(y - eyeY), z - eyeZ + eyelid.depth);
      const weight: number = eye ? 1 : MathUtils.smoothstep(edge, 0, eyelid.rim);
      delta.setXYZ(index, 0, (eyeY - y) * weight, eye ? -eyelid.tuck : Math.max(0, eyeZ - z) * weight);
      continue;
    }
    const below: number = lip - y;
    const skin: number = MathUtils.smoothstep(z, ...FACE.front) * (1 - MathUtils.smoothstep(across, ...FACE.side));
    const outer: number = MathUtils.smoothstep(across, 0, FACE.corner);
    const lips: number = (1 - outer) * skin * (1 - MathUtils.smoothstep(Math.abs(below), 0, FACE.lipBand));
    if (shape === 'round') {
      delta.setXYZ(index, -x * FACE.round * lips, 0, FACE.forward * lips);
      continue;
    }
    const crease: number = MathUtils.smoothstep(below, -FACE.crease, FACE.crease);
    const split: number = normal === undefined ? crease : MathUtils.smoothstep(normal.getY(index), -1, 1);
    const seam: number = MathUtils.lerp(split, crease, MathUtils.smoothstep(Math.abs(below), FACE.crease, FACE.seam));
    const drop: number = skin * seam * (1 - MathUtils.smoothstep(below, ...FACE.chin));
    const jaw: number = drop * (1 - outer * (1 - MathUtils.smoothstep(below, 0, FACE.chin[0])));
    delta.setXYZ(index, 0, -FACE.jaw * jaw + FACE.raise * lips, -FACE.retreat * jaw);
  }
  geometry.morphTargetsRelative = true;
  geometry.morphAttributes.position ??= [];
  geometry.morphAttributes.position.push(delta);
  geometry.morphAttributes.normal?.push(new Float32BufferAttribute(new Float32Array(position.count * 3), 3));
}

export function createSpeakerFace(model: Object3D, frame: Frame): SpeakerFace {
  const parts: Part[] = [];
  const speech: Vector3 = new Vector3(FACE[frame].lip, 0, 0);
  const consonants = new Vector2();
  const diction = new Vector2();
  model.traverse((mesh: Object3D): void => {
    if (!isMesh(mesh)) return;
    const eye: boolean = mesh.name === 'Eyes' || mesh.userData['name'] === 'Eyes';
    if (!eye && mesh.name !== 'Head' && mesh.userData['name'] !== 'Head') return;
    const rest: BufferGeometry = mesh.geometry;
    const blink: boolean = (rest.morphAttributes.position?.length ?? 0) === 0;
    if (!blink && (eye || !rest.morphTargetsRelative)) return;
    const geometry: BufferGeometry = rest.clone();
    const dictionary = mesh.morphTargetDictionary;
    parts.push({ mesh, rest, geometry, dictionary, influences: mesh.morphTargetInfluences, restore: eye ? null : shadeMouth(mesh, speech, consonants, diction) });
    if (blink) createShape(geometry, frame, 'close_eyes', eye);
    if (!eye) {
      createShape(geometry, frame, 'jaw', false);
      createShape(geometry, frame, 'round', false);
    }
    mesh.geometry = geometry;
    mesh.updateMorphTargets();
    mesh.morphTargetDictionary = { ...mesh.morphTargetDictionary, ...dictionary };
  });
  const blink: Blink = createWayfarerBlink(model);
  return {
    update(nowMs: number, pose: SpeechPose | number, round: number = 0): void {
      blink.update(nowMs);
      const mouth = typeof pose === 'number' ? pose : pose.open;
      const curve = typeof pose === 'number' ? pose * round : pose.round - pose.wide * FACE.spread;
      speech.set(FACE[frame].lip, mouth, curve);
      if (typeof pose === 'number') {
        consonants.set(0, 0);
        diction.set(0, 0);
      } else {
        consonants.set(pose.teeth, pose.press);
        diction.set(pose.bite, pose.tongue);
      }
      for (const { mesh } of parts) {
        const values: number[] | undefined = mesh.morphTargetInfluences;
        const jaw: number | undefined = mesh.morphTargetDictionary?.['jaw'];
        const pucker: number | undefined = mesh.morphTargetDictionary?.['round'];
        if (values === undefined || jaw === undefined || pucker === undefined) continue;
        values[jaw] = mouth;
        values[pucker] = curve;
      }
    },
    dispose(): void {
      blink.dispose();
      for (const { mesh, rest, geometry, dictionary, influences, restore } of parts) {
        restore?.();
        mesh.geometry = rest;
        mesh.morphTargetDictionary = dictionary;
        mesh.morphTargetInfluences = influences;
        geometry.dispose();
      }
    },
  };
}
