import type { Object3D, PerspectiveCamera, Scene, WebGLRenderer, WebGLRenderTarget } from 'three';
import { Vector2 } from 'three';
import type { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import type { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import type { Pass } from 'three/addons/postprocessing/Pass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import type { Display } from '../settings/display.ts';
import { compileWhatDraws } from '../three-kit/dry-draw.ts';
import { FrameComposer } from './frame-composer.ts';
import type { GradeUniforms } from './grade.ts';
import { gradedOutputPass } from './grade.ts';
import type { Haze } from './haze.ts';
import type { OpeningEdgeAntialias } from './opening-edge-aa.ts';
import { repeatableHooksOf } from './scene-hooks.ts';
import type { ScenePass } from './scene-pass.ts';
import { postBufferTarget, scenePass, singleSampleAntialias } from './scene-pass.ts';
import { SmoothedOutput } from './smoothed-output.ts';
import { TemporalPass } from './temporal.ts';

export interface DrawnLook {
  readonly shadows: boolean;
  readonly bloom: boolean;
  readonly samples: number;
  readonly filter: Display['filter'];
}

export interface FramePasses {
  readonly composer: EffectComposer;
  readonly target: WebGLRenderTarget;
  readonly temporal: TemporalPass | null;
}

export function sizePasses(composer: Pick<EffectComposer, 'setSize'>, target: Pick<WebGLRenderTarget, 'width' | 'height'>, width: number, height: number, ratio: number): void {
  const across: number = width * ratio;
  const down: number = height * ratio;
  if (target.width !== across || target.height !== down) composer.setSize(across, down);
}

export function disposePasses(composer: EffectComposer, kept: readonly (Pass | null)[]): void {
  for (const pass of composer.passes) if (!kept.includes(pass)) pass.dispose();
  composer.dispose();
}

export interface BloomTuning {
  readonly bloomStrength: number;
  readonly bloomRadius: number;
  readonly bloomThreshold: number;
  readonly bloomScale: number;
  readonly bloomMaxWidth: number;
}

export interface FramePassParts {
  readonly renderer: WebGLRenderer;
  readonly scene: Scene;
  readonly camera: PerspectiveCamera;
  readonly haze: Haze;
  readonly grade: GradeUniforms;
  readonly openingEdge: OpeningEdgeAntialias;
  readonly tuning: BloomTuning;
}

export interface FramePassBuilder {
  readonly build: (look: DrawnLook, finishing: Pass | null, tearing: Pass | null) => FramePasses;
  readonly compile: (built: EffectComposer) => Promise<void>;
}

export function createFramePasses({ renderer, scene, camera, haze, grade, openingEdge, tuning }: FramePassParts): FramePassBuilder {
  const build = ({ samples, bloom: blooming, filter }: DrawnLook, finishing: Pass | null, tearing: Pass | null): FramePasses => {
    const made: FrameComposer = new FrameComposer(renderer, postBufferTarget(false));
    made.setPixelRatio(1);
    const drawn: ScenePass = scenePass(scene, camera, samples, blooming, (picture: WebGLRenderTarget): void => made.handOn(picture));
    made.addPass(drawn.pass);
    const steadied: TemporalPass | null = filter === 'taa' ? new TemporalPass(drawn.target) : null;
    if (steadied !== null) made.addPass(steadied);
    if (blooming) {
      const bloom: UnrealBloomPass = new UnrealBloomPass(new Vector2(1, 1), tuning.bloomStrength, tuning.bloomRadius, tuning.bloomThreshold);
      const sizeBloom = bloom.setSize.bind(bloom);
      bloom.setSize = (width: number, height: number): void => {
        const scale: number = Math.min(tuning.bloomScale, tuning.bloomMaxWidth / Math.max(width, height));
        sizeBloom(Math.max(2, Math.round(width * scale)), Math.max(2, Math.round(height * scale)));
      };
      made.addPass(bloom);
    }
    if (finishing !== null) made.addPass(finishing);
    const graded: OutputPass = haze.patch(gradedOutputPass(grade));
    const output: OutputPass = samples > 0 ? openingEdge.output(graded) : graded;
    made.addPass(filter === 'fxaa' ? new SmoothedOutput(output, singleSampleAntialias()) : output);
    if (tearing !== null) made.addPass(tearing);
    return { composer: made, target: drawn.target, temporal: steadied };
  };

  const compile = (built: EffectComposer): Promise<void> => {
    const previous: WebGLRenderTarget | null = renderer.getRenderTarget();
    const read: WebGLRenderTarget = built.readBuffer;
    const write: WebGLRenderTarget = built.writeBuffer;
    try {
      const inWorld = (drawn: Object3D): boolean => {
        if (drawn !== scene) return false;
        for (const hook of repeatableHooksOf(scene)) hook(renderer, camera);
        return true;
      };
      return compileWhatDraws(renderer, inWorld, (): void => built.render(0));
    } finally {
      built.readBuffer = read;
      built.writeBuffer = write;
      renderer.setRenderTarget(previous);
    }
  };
  return { build, compile };
}
