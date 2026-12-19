import { Matrix4, ShaderMaterial, Vector2, Vector3 } from 'three';
import type { PerspectiveCamera, WebGLRenderer, WebGLRenderTarget } from 'three';
import { FullScreenQuad, Pass } from 'three/addons/postprocessing/Pass.js';
import { CopyShader } from 'three/addons/shaders/CopyShader.js';
import { postBufferTarget } from './scene-pass.ts';

const TEMPORAL = {
  offsets: [[-0.25, -0.375], [0.25, 0.375], [0.375, -0.25], [-0.375, 0.25]],
  maxGap: 250,
  maxJump: 4,
  weight: 0.78,
} as const;

export function reuseFrame(elapsed: number, distance: number): boolean {
  return elapsed >= 0 && elapsed <= TEMPORAL.maxGap && distance <= TEMPORAL.maxJump;
}

const RESOLVE: string = `
uniform sampler2D currentFrame, lastFrame, depthMap;
uniform mat4 reprojection;
uniform vec2 texel;
uniform float weight;
varying vec2 vUv;

void main() {
  vec4 current = texture2D(currentFrame, vUv);
  float depth = texture2D(depthMap, vUv).x;
  vec4 previous = reprojection * vec4(vec3(vUv, depth) * 2.0 - 1.0, 1.0);
  vec2 uv = previous.xy / previous.w * 0.5 + 0.5;
  vec3 lo = current.rgb, hi = current.rgb;
  for (int i = 0; i < 4; i++) {
    vec2 dir = i < 2 ? vec2(1.,0.) : vec2(0.,1.);
    vec3 tap = texture2D(currentFrame, vUv + dir * texel * (i % 2 == 0 ? 1. : -1.)).rgb;
    lo = min(lo, tap);
    hi = max(hi, tap);
  }
  vec3 history = clamp(texture2D(lastFrame, uv).rgb, lo, hi);
  vec3 delta = abs(current.rgb - history) / (0.05 + hi);
  float reject = smoothstep(0.25, 1.0, max(delta.r, max(delta.g, delta.b)));
  float blend = previous.w > 0.0 && all(lessThan(abs(uv - 0.5), vec2(0.5))) ? weight * (1.0 - 0.8 * reject) : 0.0;
  gl_FragColor = vec4(mix(current.rgb, history, blend), current.a);
}`;

export class TemporalPass extends Pass {
  private history = postBufferTarget(false);
  private next = postBufferTarget(false);
  private readonly texel = new Vector2();
  private readonly previous = new Matrix4();
  private readonly transform = new Matrix4();
  private readonly projection = new Matrix4();
  private readonly position = new Vector3();
  private readonly weight = { value: 0 };
  private readonly current = { value: this.next.texture };
  private readonly last = { value: this.history.texture };
  private readonly resolve: ShaderMaterial;
  private readonly output = { value: this.next.texture };
  private readonly copy = new ShaderMaterial({ ...CopyShader, uniforms: { tDiffuse: this.output, opacity: { value: 1 } }, depthTest: false, depthWrite: false });
  private readonly quad = new FullScreenQuad(this.copy);
  private time = Number.NEGATIVE_INFINITY;
  private index = 0;

  constructor(scene: WebGLRenderTarget) {
    super();
    this.resolve = new ShaderMaterial({
      uniforms: { currentFrame: this.current, lastFrame: this.last, depthMap: { value: scene.depthTexture }, reprojection: { value: this.transform }, texel: { value: this.texel }, weight: this.weight },
      vertexShader: CopyShader.vertexShader, fragmentShader: RESOLVE, depthTest: false, depthWrite: false,
    });
  }

  override setSize(width: number, height: number): void {
    this.history.setSize(width, height);
    this.next.setSize(width, height);
    this.texel.set(1 / width, 1 / height);
    this.time = Number.NEGATIVE_INFINITY;
  }

  begin(camera: PerspectiveCamera, now: number): void {
    camera.updateMatrixWorld();
    this.weight.value = reuseFrame(now - this.time, camera.position.distanceTo(this.position)) ? TEMPORAL.weight : 0;
    this.position.copy(camera.position);
    this.time = now;
    this.projection.copy(camera.projectionMatrix);
    const offset = TEMPORAL.offsets[this.index] ?? TEMPORAL.offsets[0];
    this.index = (this.index + 1) % TEMPORAL.offsets.length;
    const elements = camera.projectionMatrix.elements;
    elements[8] -= 2 * offset[0] * this.texel.x;
    elements[9] -= 2 * offset[1] * this.texel.y;
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    this.transform.copy(this.previous).multiply(camera.matrixWorld).multiply(camera.projectionMatrixInverse);
    this.previous.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  }

  restore(camera: PerspectiveCamera): void {
    camera.projectionMatrix.copy(this.projection);
    camera.projectionMatrixInverse.copy(this.projection).invert();
  }

  override render(renderer: WebGLRenderer, write: WebGLRenderTarget, read: WebGLRenderTarget): void {
    this.current.value = read.texture;
    this.last.value = this.history.texture;
    this.quad.material = this.resolve;
    renderer.setRenderTarget(this.next);
    this.quad.render(renderer);
    this.output.value = this.next.texture;
    this.quad.material = this.copy;
    renderer.setRenderTarget(write);
    this.quad.render(renderer);
    const old: WebGLRenderTarget = this.history;
    this.history = this.next;
    this.next = old;
  }

  override dispose(): void {
    this.history.dispose();
    this.next.dispose();
    this.resolve.dispose();
    this.copy.dispose();
    this.quad.dispose();
  }
}
