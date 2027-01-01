import type { Camera, Scene, WebGLRenderer } from 'three';
import { DepthTexture, HalfFloatType, Vector2, WebGLRenderTarget } from 'three';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { CopyShader } from 'three/addons/shaders/CopyShader.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';
import { renderBudget } from '../mobile/quality.ts';
import { isDryRun } from '../three-kit/dry-draw.ts';
import { drawWithoutDepth } from '../three-kit/without-depth.ts';
import { frameGuardPass } from './frame-guard.ts';
import type { GroundDecalPass } from './ground-decal.ts';
import { groundDecalPass, groundDecalsIn } from './ground-decal.ts';
import { createRainMirror, easeReflections, type RainMirror } from './rain-mirror.ts';
import { drawPosedSkins } from './skin-sight.ts';

export interface ScenePass {
  readonly pass: ShaderPass;
  readonly target: WebGLRenderTarget;
}

export function postBufferTarget(depthBuffer: boolean): WebGLRenderTarget {
  return new WebGLRenderTarget(1, 1, { type: HalfFloatType, depthBuffer });
}

export function singleSampleAntialias(): ShaderPass {
  const pass: ShaderPass = new ShaderPass(FXAAShader);
  const texel: Vector2 = new Vector2(1, 1);
  pass.uniforms['resolution'] = { value: texel };
  pass.setSize = (width: number, height: number): void => {
    texel.set(1 / Math.max(1, width), 1 / Math.max(1, height));
  };
  return pass;
}

export function scenePass(scene: Scene, camera: Camera, samples: number, guarded: boolean, handOn: (picture: WebGLRenderTarget) => void): ScenePass {
  const target: WebGLRenderTarget = new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples, depthTexture: new DepthTexture(1, 1) });
  const decals: GroundDecalPass = groundDecalPass();
  const mirror: RainMirror = createRainMirror(samples);
  const pass: ShaderPass = guarded ? frameGuardPass() : new ShaderPass(CopyShader);
  const resolve = pass.render.bind(pass);
  const resize = pass.setSize.bind(pass);
  const release = pass.dispose.bind(pass);
  pass.setSize = (width: number, height: number): void => {
    resize(width, height);
    target.setSize(width, height);
  };
  pass.render = (renderer: WebGLRenderer, writeBuffer: WebGLRenderTarget, _readBuffer: WebGLRenderTarget, deltaTime: number, maskActive: boolean): void => {
    renderer.setRenderTarget(target);
    if (!isDryRun(renderer)) easeReflections(deltaTime);
    const pace: boolean = renderBudget().name === 'mobile' && !renderer.shadowMap.enabled;
    if (pace) drawPosedSkins((): void => mirror.draw(renderer, scene, camera, target, deltaTime));
    else mirror.draw(renderer, scene, camera, target);
    pass.needsSwap = guarded || (samples > 0 && (isDryRun(renderer) || groundDecalsIn(scene).length > 0));
    if (pass.needsSwap) resolve(renderer, writeBuffer, target, deltaTime, maskActive);
    else handOn(target);
    if (target.depthTexture !== null) decals.draw(renderer, scene, camera, pass.needsSwap ? writeBuffer : target, target.depthTexture, pass.needsSwap ? undefined : drawWithoutDepth);
  };
  pass.dispose = (): void => {
    release();
    mirror.dispose();
    target.depthTexture?.dispose();
    target.dispose();
  };
  return { pass, target };
}
