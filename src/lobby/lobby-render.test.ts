import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Camera, Material, Object3D, Scene, WebGLRenderTarget } from 'three';
import { ACESFilmicToneMapping, Color, CustomToneMapping, LinearSRGBColorSpace, Mesh, NoToneMapping, PerspectiveCamera, Scene as ThreeScene, ShaderMaterial, SRGBColorSpace, Texture, Vector2, WebGLRenderer } from 'three';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { FRAME_GUARD_FRAGMENT } from '../render/frame-guard.ts';
import { ditheredOutputPass } from '../render/output-dither.ts';
import { SKILL_LIGHT_UNIFORMS } from '../render/skill-lights.ts';
import { STAGE } from '../render/stage.ts';
import { ZONE_BOUNCE_UNIFORMS } from '../render/zone-bounce.ts';
import { ZONE_LIGHT_UNIFORMS } from '../render/zone-light-bake.ts';
import { backdropMaterial, bloomMaterials, bloomOutputFragment, createLobbyPipeline, LOBBY_RENDER, lobbyPixelRatio, lobbySamples, lobbyTargetSize, outputDefines, quadScene } from './lobby-render.ts';

void test('the lobby draws at the device ratio up to 2 on desktop and 1.5 on mobile when the canvas has that many pixels', (): void => {
  assert.equal(lobbyPixelRatio('desktop', 3, 3), 2);
  assert.equal(lobbyPixelRatio('desktop', 2, 2), 2);
  assert.equal(lobbyPixelRatio('desktop', 1, 2), 1);
  assert.equal(lobbyPixelRatio('mobile', 3, 3), 1.5);
  assert.equal(lobbyPixelRatio('mobile', 0, 0), 1);
});

void test('the lobby never draws more pixels than the canvas shows, so it does not supersample on the GPU every frame', (): void => {
  assert.equal(lobbyPixelRatio('desktop', 2, 1.5), 1.5);
  assert.equal(lobbyPixelRatio('mobile', 3, 1.25), 1.25);
  for (const name of ['desktop', 'mobile'] as const) {
    for (const device of [1, 1.5, 2, 3]) {
      for (const canvas of [0.75, 1, 1.25, 1.5, 2]) assert.ok(lobbyPixelRatio(name, device, canvas) <= canvas, `${name} at ${device} on a ${canvas} canvas`);
    }
  }
});

void test('every lobby tier keeps multisampling on', (): void => {
  assert.ok(LOBBY_RENDER.tiers.desktop.samples >= 4);
  assert.ok(LOBBY_RENDER.tiers.mobile.samples >= 4);
});

void test('the bloom is added to the scene inside the output pass, before tone mapping and the dither, so the scene target is not drawn a second time', (): void => {
  const fragment: string = bloomOutputFragment(ditheredOutputPass().material.fragmentShader);
  assert.match(fragment, /uniform sampler2D tBloom;/);
  const added: number = fragment.indexOf('gl_FragColor = texture2D( tDiffuse, vUv ) + texture2D( tBloom, vUv );');
  assert.ok(added > 0);
  assert.ok(added < fragment.indexOf('ToneMapping( gl_FragColor.rgb )'));
  assert.ok(added < fragment.indexOf('ditherOutput( gl_FragColor.rgb )'));
});

void test('an output shader with no scene read is refused instead of silently dropping the bloom', (): void => {
  assert.throws((): string => bloomOutputFragment('void main() { gl_FragColor = vec4(1.0); }'));
});

void test('the output pass is compiled with the defines it gives itself on its first frame, so that frame finds its program ready', (): void => {
  assert.deepEqual(outputDefines(SRGBColorSpace, CustomToneMapping), { SRGB_TRANSFER: '', CUSTOM_TONE_MAPPING: '' });
  assert.deepEqual(outputDefines(LinearSRGBColorSpace, NoToneMapping), {});
  assert.deepEqual(outputDefines(SRGBColorSpace, ACESFilmicToneMapping), { SRGB_TRANSFER: '', ACES_FILMIC_TONE_MAPPING: '' });
});

void test('every material the bloom draws with is in the set compiled before the lobby is shown, each on a quad the frame draws it on', (): void => {
  const pass: UnrealBloomPass = new UnrealBloomPass(new Vector2(4, 4), 0.4, 0.7, 0.8);
  const materials: readonly ShaderMaterial[] = bloomMaterials(pass);
  assert.ok(materials.includes(pass.materialHighPassFilter));
  assert.ok(materials.includes(pass.compositeMaterial));
  for (const blur of pass.separableBlurMaterials) assert.ok(materials.includes(blur));
  const scene: Scene = quadScene(materials);
  const drawn: Material[] = [];
  scene.traverse((object: Object3D): void => {
    if (object instanceof Mesh && object.material instanceof ShaderMaterial) drawn.push(object.material);
  });
  assert.deepEqual(drawn, [...materials]);
});

void test('the sky is drawn behind the scene by its own quad, never as a scene background the warm-up cannot compile', (): void => {
  const sky: Texture = new Texture();
  const material: ShaderMaterial = backdropMaterial(sky);
  assert.equal(material.uniforms['tMap']?.value, sky);
  assert.equal(material.depthTest, false);
  assert.equal(material.depthWrite, false);
});

void test('lobby sample count is capped to device maxSamples and target sizes are rounded integers', (): void => {
  assert.equal(lobbySamples(4, 8), 4);
  assert.equal(lobbySamples(4, 2), 2);
  assert.equal(lobbySamples(4, 0), 0);
  assert.deepEqual(lobbyTargetSize(1511, 851, 1.5), { width: 2267, height: 1277 });
  assert.deepEqual(lobbyTargetSize(0.1, 0.1, 1), { width: 1, height: 1 });
});

void test('the lobby pipeline compiles frame guard, sanitizes before bloom and output, suspends zone lighting, holds exposure, and avoids target rebuilds when capped', async (): Promise<void> => {
  const compiledTargets: (WebGLRenderTarget | null)[] = [];
  const compiledMaterials: ShaderMaterial[] = [];
  const drawnOrder: { readonly target: WebGLRenderTarget | null; readonly kind: string; readonly exposure: number; readonly bounce: number; readonly zoneLight: number; readonly skillLights: number }[] = [];
  let currentTarget: WebGLRenderTarget | null = null;
  let clearColor: Color = new Color(0x000000);
  let clearAlpha: number = 1;
  let exposure: number = 1.9;
  const builtProgram: { usedTimes: number } = { usedTimes: 1 };
  const rendererCandidate: unknown = Object.setPrototypeOf(
    {
      capabilities: { getMaxAnisotropy: (): number => 8, maxSamples: 2 },
      info: { programs: [builtProgram] },
      shadowMap: { enabled: false, type: 0 },
      outputColorSpace: SRGBColorSpace,
      toneMapping: CustomToneMapping,
      get toneMappingExposure(): number {
        return exposure;
      },
      set toneMappingExposure(value: number) {
        exposure = value;
      },
      autoClear: true,
      sortObjects: true,
      getPixelRatio: (): number => 1.5,
      getSize: (out: Vector2): Vector2 => out.set(1511, 851),
      getRenderTarget: (): WebGLRenderTarget | null => currentTarget,
      setRenderTarget: (target: WebGLRenderTarget | null): void => {
        currentTarget = target;
      },
      getClearColor: (out: Color): Color => out.copy(clearColor),
      getClearAlpha: (): number => clearAlpha,
      setClearColor: (color: Color, alpha: number): void => {
        clearColor = color.clone();
        clearAlpha = alpha;
      },
      clear: (): void => undefined,
      initTexture: (): void => undefined,
      strips: (): null => null,
      compileAsync: (root: Object3D): Promise<Object3D> => {
        compiledTargets.push(currentTarget);
        root.traverse((node: Object3D): void => {
          if (node instanceof Mesh && node.material instanceof ShaderMaterial) compiledMaterials.push(node.material);
        });
        return Promise.resolve(root);
      },
      render: (object: Object3D, _viewer: Camera): void => {
        let kind: string = 'scene';
        if (object instanceof Mesh && object.material instanceof ShaderMaterial) {
          if (object.material.fragmentShader === FRAME_GUARD_FRAGMENT) kind = 'guard';
          else if (object.material.fragmentShader.includes('tBloom')) kind = 'output';
          else if (object.material.fragmentShader.includes('tMap')) kind = 'sky';
          else kind = 'bloom';
        } else if (object instanceof Mesh) {
          kind = 'output';
        }
        drawnOrder.push({
          target: currentTarget,
          kind,
          exposure,
          bounce: ZONE_BOUNCE_UNIFORMS.uBounceStrength.value,
          zoneLight: ZONE_LIGHT_UNIFORMS.uZoneLightOn.value,
          skillLights: SKILL_LIGHT_UNIFORMS.uSkillLightCount.value,
        });
      },
    },
    WebGLRenderer.prototype,
  );
  if (!(rendererCandidate instanceof WebGLRenderer)) throw new Error('expected WebGLRenderer');
  const fakeRenderer: WebGLRenderer = rendererCandidate;

  const scene: ThreeScene = new ThreeScene();
  const camera: PerspectiveCamera = new PerspectiveCamera();
  const pacer = { now: (): number => 0, next: (): Promise<void> => Promise.resolve() };
  let blooms: boolean = true;
  const pipeline = createLobbyPipeline(fakeRenderer, scene, camera, new Texture(), pacer, (): { readonly bloom: boolean; readonly samples: number } => ({ bloom: blooms, samples: 4 }));

  const savedBounce: number = ZONE_BOUNCE_UNIFORMS.uBounceStrength.value;
  const savedLight: number = ZONE_LIGHT_UNIFORMS.uZoneLightOn.value;
  const savedSkillLights: number = SKILL_LIGHT_UNIFORMS.uSkillLightCount.value;
  ZONE_BOUNCE_UNIFORMS.uBounceStrength.value = 0.85;
  ZONE_LIGHT_UNIFORMS.uZoneLightOn.value = 0.9;
  SKILL_LIGHT_UNIFORMS.uSkillLightCount.value = 4;
  try {
    await pipeline.compile('desktop');
    assert.ok(compiledMaterials.some((material: ShaderMaterial): boolean => material.fragmentShader === FRAME_GUARD_FRAGMENT));

    pipeline.render('desktop', 2);
    assert.equal(builtProgram.usedTimes, 2, 'a desktop lobby keeps the programs it built, so a hero switched away and back does not link them again');
    const guardDraw = drawnOrder.find((entry): boolean => entry.kind === 'guard');
    const sceneDraw = drawnOrder.find((entry): boolean => entry.kind === 'scene');
    const firstBloomIdx: number = drawnOrder.findIndex((entry): boolean => entry.kind === 'bloom');
    const guardIdx: number = drawnOrder.findIndex((entry): boolean => entry.kind === 'guard');
    const outputIdx: number = drawnOrder.findIndex((entry): boolean => entry.kind === 'output');

    assert.ok(sceneDraw !== undefined && guardDraw !== undefined && sceneDraw.target !== null && guardDraw.target !== null);
    assert.ok(guardIdx > 0 && guardIdx < firstBloomIdx && firstBloomIdx < outputIdx);
    assert.equal(sceneDraw.target.samples, 2);
    assert.equal(sceneDraw.target.width, 2267);
    assert.equal(sceneDraw.target.height, 1277);
    assert.equal(guardDraw.target.samples, 0);
    assert.equal(guardDraw.target.width, 2267);
    assert.equal(guardDraw.target.height, 1277);
    assert.equal(sceneDraw.bounce, 0);
    assert.equal(sceneDraw.zoneLight, 0);
    assert.equal(sceneDraw.skillLights, 0);
    assert.equal(sceneDraw.exposure, STAGE.exposure);
    assert.equal(fakeRenderer.toneMappingExposure, 1.9);
    assert.equal(ZONE_BOUNCE_UNIFORMS.uBounceStrength.value, 0.85);
    assert.equal(ZONE_LIGHT_UNIFORMS.uZoneLightOn.value, 0.9);
    assert.equal(SKILL_LIGHT_UNIFORMS.uSkillLightCount.value, 4);

    const firstTarget = sceneDraw.target;
    const firstGuarded = guardDraw.target;
    drawnOrder.length = 0;
    pipeline.render('desktop', 2);
    assert.equal(drawnOrder.find((entry): boolean => entry.kind === 'scene')?.target, firstTarget);
    assert.equal(drawnOrder.find((entry): boolean => entry.kind === 'guard')?.target, firstGuarded);

    let disposedGuarded: number = 0;
    firstGuarded.addEventListener('dispose', (): void => {
      disposedGuarded += 1;
    });
    pipeline.release();
    assert.equal(disposedGuarded, 1);

    blooms = false;
    drawnOrder.length = 0;
    pipeline.render('desktop', 2);
    assert.equal(drawnOrder.length, 4, 'with the bloom off a frame is the sky, the scene, the guard and the output, and not one blur');
  } finally {
    ZONE_BOUNCE_UNIFORMS.uBounceStrength.value = savedBounce;
    ZONE_LIGHT_UNIFORMS.uZoneLightOn.value = savedLight;
    SKILL_LIGHT_UNIFORMS.uSkillLightCount.value = savedSkillLights;
  }
});
