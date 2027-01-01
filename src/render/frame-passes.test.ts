import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { IUniform, Object3D, Vector2, WebGLRenderTarget } from 'three';
import { Mesh, NoToneMapping, PerspectiveCamera, Scene, ShaderMaterial, SRGBColorSpace, Texture, UnsignedByteType, WebGLRenderer } from 'three';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { CopyShader } from 'three/addons/shaders/CopyShader.js';
import type { DrawnLook, FramePasses } from './frame-passes.ts';
import { createFramePasses } from './frame-passes.ts';
import { createGradeUniforms } from './grade.ts';
import { groundDecalBox, layOnGround, liftOffGround } from './ground-decal.ts';
import { createHaze } from './haze.ts';
import { createOpeningEdgeAntialias } from './opening-edge-aa.ts';

const LOW: DrawnLook = { shadows: false, bloom: false, samples: 0, filter: 'fxaa' };
const MEDIUM: DrawnLook = { shadows: true, bloom: true, samples: 0, filter: 'fxaa' };
const HIGH: DrawnLook = { shadows: true, bloom: true, samples: 4, filter: 'off' };
const PLAIN_EDGES: DrawnLook = { shadows: true, bloom: false, samples: 4, filter: 'off' };
const STEADIED: DrawnLook = { shadows: false, bloom: false, samples: 0, filter: 'taa' };

interface Step {
  readonly what: string;
  readonly reads: Texture | null;
  readonly into: WebGLRenderTarget | null;
  readonly depth: boolean;
}

interface Rig {
  readonly renderer: WebGLRenderer;
  readonly steps: Step[];
}

function materialOf(object: Object3D): ShaderMaterial | null {
  const made: unknown = object instanceof Mesh ? object.material : null;
  return made instanceof ShaderMaterial ? made : null;
}

function standIn(world: Scene): Rig {
  const steps: Step[] = [];
  let into: WebGLRenderTarget | null = null;
  let depth: boolean = true;
  const handle: object = {};
  const made: unknown = Object.create(WebGLRenderer.prototype);
  assert.ok(made instanceof WebGLRenderer);
  Object.assign(made, {
    toneMapping: NoToneMapping,
    toneMappingExposure: 1,
    autoClear: true,
    info: { autoReset: true },
    properties: { get: (): object => ({ __webglTexture: handle }) },
    getContext: (): object => ({
      FRAMEBUFFER: 1,
      DEPTH_ATTACHMENT: 2,
      TEXTURE_2D: 3,
      framebufferTexture2D(_target: number, _attachment: number, _kind: number, texture: object | null): void {
        assert.ok(texture === null || texture === handle);
        depth = texture !== null;
      },
    }),
    getPixelRatio: (): number => 1,
    getSize: (out: Vector2): Vector2 => out.set(64, 32),
    getRenderTarget: (): WebGLRenderTarget | null => into,
    setRenderTarget(target: WebGLRenderTarget | null): void {
      into = target;
    },
    getClearColor: (): void => undefined,
    getClearAlpha: (): number => 1,
    setClearColor: (): void => undefined,
    clear: (): void => undefined,
    render(drawn: Object3D): void {
      const material: ShaderMaterial | null = materialOf(drawn);
      const source: IUniform<unknown> | undefined = material?.uniforms['tDiffuse'];
      const what: string = drawn === world ? 'world' : material === null ? 'decals' : material.name === '' ? 'glow' : material.name;
      steps.push({ what, reads: source?.value instanceof Texture ? source.value : null, into, depth });
    },
  });
  made.outputColorSpace = SRGBColorSpace;
  return { renderer: made, steps };
}

interface Built {
  readonly passes: FramePasses;
  readonly steps: Step[];
  readonly frame: () => readonly Step[];
}

function chain(look: DrawnLook, world: Scene = new Scene(), finishing: ShaderPass | null = null, tearing: ShaderPass | null = null): Built {
  const { renderer, steps }: Rig = standIn(world);
  const passes: FramePasses = createFramePasses({
    renderer,
    scene: world,
    camera: new PerspectiveCamera(),
    haze: createHaze(),
    grade: createGradeUniforms(),
    openingEdge: createOpeningEdgeAntialias(),
    tuning: { bloomStrength: 0.3, bloomRadius: 0.5, bloomThreshold: 1, bloomScale: 0.5, bloomMaxWidth: 640 },
  }).build(look, finishing, tearing);
  passes.composer.setSize(64, 32);
  return {
    passes,
    steps,
    frame: (): readonly Step[] => {
      steps.length = 0;
      passes.composer.render(0.016);
      return [...steps];
    },
  };
}

const names = (steps: readonly Step[]): readonly string[] => steps.map(({ what }: Step): string => what);

function named(name: string): ShaderPass {
  return new ShaderPass({ ...CopyShader, name });
}

function decalIn(world: Scene): Mesh {
  const decal: Mesh = new Mesh(groundDecalBox(1), new ShaderMaterial());
  layOnGround(decal);
  world.add(decal);
  return decal;
}

void test('the low level draws the world once, colours it into an eight bit picture and smooths that onto the screen, with nothing between', (): void => {
  const { passes, frame }: Built = chain(LOW);
  for (let turn: number = 0; turn < 3; turn += 1) {
    const steps: readonly Step[] = frame();
    assert.deepEqual(names(steps), ['world', 'OutputShader', 'FXAAShader']);
    const [world, coloured, smoothed]: readonly Step[] = steps;
    assert.equal(world?.into, passes.target);
    assert.equal(coloured?.reads, passes.target.texture);
    assert.equal(coloured.into?.texture.type, UnsignedByteType);
    assert.equal(coloured.into.depthBuffer, false);
    assert.equal(smoothed?.reads, coloured.into.texture);
    assert.equal(smoothed.into, null);
  }
});

void test('light on the ground is laid straight onto the drawn world, with its depth taken off while it is read and put back after', (): void => {
  const world: Scene = new Scene();
  const decal: Mesh = decalIn(world);
  const { passes, frame }: Built = chain(LOW, world);
  const steps: readonly Step[] = frame();
  assert.deepEqual(names(steps), ['world', 'decals', 'OutputShader', 'FXAAShader']);
  assert.equal(steps[1]?.into, passes.target);
  assert.deepEqual(steps.map(({ depth }: Step): boolean => depth), [true, false, true, true]);
  assert.equal(steps[2]?.reads, passes.target.texture);
  liftOffGround(decal);
});

void test('with glow the world is guarded into its own picture first, and light on the ground goes onto that', (): void => {
  const world: Scene = new Scene();
  const decal: Mesh = decalIn(world);
  for (const look of [MEDIUM, HIGH]) {
    const { passes, frame }: Built = chain(look, world);
    for (let turn: number = 0; turn < 2; turn += 1) {
      const steps: readonly Step[] = frame();
      const guard: Step | undefined = steps[1];
      assert.equal(guard?.what, 'FrameGuard');
      assert.equal(guard.reads, passes.target.texture);
      assert.notEqual(guard.into, passes.target);
      assert.deepEqual([steps[2]?.what, steps[2]?.into, steps[2]?.depth], ['decals', guard.into, true]);
      const output: Step | undefined = steps.find(({ what }: Step): boolean => what === 'OutputShader');
      assert.equal(output?.reads, guard.into?.texture);
      assert.equal(steps.at(-1)?.what, look === HIGH ? 'OutputShader' : 'FXAAShader');
      assert.equal(steps.at(-1)?.into, null);
    }
  }
  liftOffGround(decal);
});

void test('a smoothed edge world without glow is copied only while light lies on the ground', (): void => {
  const world: Scene = new Scene();
  const { passes, frame }: Built = chain(PLAIN_EDGES, world);
  assert.deepEqual(names(frame()), ['world', 'OutputShader']);
  const decal: Mesh = decalIn(world);
  const laid: readonly Step[] = frame();
  assert.deepEqual(names(laid), ['world', 'CopyShader', 'decals', 'OutputShader']);
  assert.notEqual(laid[2]?.into, passes.target);
  assert.equal(laid[3]?.reads, laid[2]?.into?.texture);
  liftOffGround(decal);
  const after: readonly Step[] = frame();
  assert.deepEqual(names(after), ['world', 'OutputShader']);
  assert.equal(after[1]?.reads, passes.target.texture);
});

void test('no later step ever draws into the drawn world, whose depth the haze still reads', (): void => {
  for (const look of [LOW, MEDIUM, HIGH, PLAIN_EDGES, STEADIED]) {
    const { passes, frame }: Built = chain(look, new Scene(), named('Finishing'), named('Tearing'));
    for (let turn: number = 0; turn < 3; turn += 1) {
      const steps: readonly Step[] = frame();
      assert.deepEqual(names(steps).filter((what: string): boolean => ['Finishing', 'OutputShader', 'Tearing'].includes(what)), ['Finishing', 'OutputShader', 'Tearing']);
      for (const [index, { what, into, reads }] of steps.entries()) {
        if (index > 0) assert.notEqual(into, passes.target, what);
        if (index > 0 && into !== null) assert.notEqual(reads, into.texture, what);
      }
      assert.equal(steps.at(-1)?.into, null);
    }
  }
});

void test('the steps let go of every picture they own', (): void => {
  const { passes, frame }: Built = chain(LOW);
  const gone: string[] = [];
  const coloured: WebGLRenderTarget | null | undefined = frame()[1]?.into;
  coloured?.addEventListener('dispose', (): void => void gone.push('coloured'));
  passes.target.addEventListener('dispose', (): void => void gone.push('world'));
  for (const pass of passes.composer.passes) pass.dispose();
  assert.deepEqual(gone.toSorted(), ['coloured', 'world']);
});
