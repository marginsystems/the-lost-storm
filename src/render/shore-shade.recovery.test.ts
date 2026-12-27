import assert from 'node:assert/strict';
import { getEventListeners } from 'node:events';
import { test } from 'node:test';
import { BoxGeometry, InstancedMesh, type Color } from 'three';
import { createShoreMirror, type ShoreMirror } from './shore-mirror.ts';
import { createShoreShade, type ShadeRenderer, type ShoreShade } from './shore-shade.ts';

void test('restored shore shadows and reflections redraw once on the next frame and release their listeners', (): void => {
  const canvas: EventTarget = new EventTarget();
  let draws: number = 0;
  const renderer: ShadeRenderer = {
    domElement: canvas,
    autoClear: true,
    getClearAlpha: (): number => 1,
    getClearColor: (into: Color): Color => into.set(0),
    getRenderTarget: (): null => null,
    render: (): void => { draws += 1; },
    setClearColor: (): void => undefined,
    setRenderTarget: (): void => undefined,
  };
  const shade: ShoreShade = createShoreShade(true);
  const mirror: ShoreMirror = createShoreMirror(true);
  const rock: InstancedMesh = new InstancedMesh(new BoxGeometry(), undefined, 1);
  shade.cast([rock]);
  mirror.cast([rock]);
  const frame = (): void => {
    shade.bake(renderer);
    mirror.bake(renderer);
  };
  frame();
  frame();
  assert.equal(draws, 2);
  canvas.dispatchEvent(new Event('webglcontextrestored'));
  canvas.dispatchEvent(new Event('webglcontextrestored'));
  assert.equal(draws, 2);
  frame();
  frame();
  assert.equal(draws, 4);
  shade.dispose();
  canvas.dispatchEvent(new Event('webglcontextrestored'));
  assert.equal(mirror.bake(renderer), true);
  assert.equal(draws, 5);
  mirror.dispose();
  assert.equal(getEventListeners(canvas, 'webglcontextrestored').length, 0);
});
