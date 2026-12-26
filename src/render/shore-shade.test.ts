import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BoxGeometry, Color, InstancedMesh, ShaderChunk } from 'three';
import type { ColorRepresentation, Vector2, WebGLRenderTarget } from 'three';
import { fromShore } from '../../sim/world/shore.ts';
import { FAR_LIGHT } from './far-light.ts';
import { shadedLights } from './shore-ground-shader.ts';
import type { ShadeRenderer, ShoreShade } from './shore-shade.ts';
import { createShoreShade, shadeSlant } from './shore-shade.ts';
import { STAGE } from './stage.ts';

void test('a shadow on the shore falls away from the storm light whichever way the shore faces', (): void => {
  for (const turn of [0, 0.7, 2.1, 4.4]) {
    const facing = { x: Math.sin(turn), z: Math.cos(turn) };
    const slant: Vector2 = shadeSlant(facing);
    const world = fromShore({ at: { x: 0, z: 0 }, facing, returned: false }, { x: slant.x, z: slant.y });
    assert.ok(Math.abs(world.x + STAGE.stormOffsetX / STAGE.stormOffsetY) < 1e-9);
    assert.ok(Math.abs(world.z + STAGE.stormOffsetZ / STAGE.stormOffsetY) < 1e-9);
  }
});

void test('the prop shade dims the storm light and a far flash where three.js reads them, and no lamp nearby', (): void => {
  const lights: string = shadedLights();
  const before: string[] = lights.split('directLight.color *= shoreCast;').slice(0, -1);
  assert.equal(before.length, ShaderChunk.lights_fragment_begin.split('getPointLightInfo(').length);
  before.forEach((text: string, index: number): void => {
    const read: number = text.lastIndexOf(index === before.length - 1 ? 'getDirectionalLightInfo(' : `if ( ${FAR_LIGHT.far} ) {`);
    assert.ok(read > text.lastIndexOf('getPointLightInfo('));
  });
});

void test('the cap on a lamp\'s highlight sits after the loops that add lamps and before the one that adds the storm light', (): void => {
  const lights: string = shadedLights();
  const cap: number = lights.indexOf('reflectedLight.directSpecular = min(');
  const lamps: readonly number[] = ['NUM_POINT_LIGHTS', 'NUM_SPOT_LIGHTS'].map((kind: string): number => lights.lastIndexOf(`i < ${kind};`));
  for (const loop of lamps) assert.ok(loop > 0 && loop < cap, `a lamp loop at ${loop}, the cap at ${cap}`);
  assert.ok(lights.indexOf('i < NUM_DIR_LIGHTS;') > cap);
});

void test('a shade that fails to draw gives the renderer back as it was and is drawn again the next time', (): void => {
  const clear: Color = new Color(0x123456);
  let alpha: number = 0.5;
  let target: WebGLRenderTarget | null = null;
  let broken: boolean = true;
  const renderer: ShadeRenderer = {
    autoClear: false,
    getClearAlpha: (): number => alpha,
    getClearColor: (into: Color): Color => into.copy(clear),
    getRenderTarget: (): WebGLRenderTarget | null => target,
    render: (): void => { if (broken) throw new Error('lost'); },
    setClearColor: (color: ColorRepresentation, opacity: number = 1): void => { clear.set(color); alpha = opacity; },
    setRenderTarget: (next: WebGLRenderTarget | null): void => { target = next; },
  };
  const shade: ShoreShade = createShoreShade(false);
  shade.cast([new InstancedMesh(new BoxGeometry(), undefined, 1)]);
  assert.throws((): boolean => shade.bake(renderer), /lost/);
  assert.deepEqual([clear.getHex(), alpha, target, renderer.autoClear], [0x123456, 0.5, null, false]);
  broken = false;
  assert.equal(shade.bake(renderer), true);
  assert.deepEqual([clear.getHex(), alpha, target, renderer.autoClear], [0x123456, 0.5, null, false]);
  assert.equal(shade.bake(renderer), false);
  shade.dispose();
});
