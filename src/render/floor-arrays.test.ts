import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LinearMipmapLinearFilter, Texture, WebGLArrayRenderTarget, type WebGLRenderTarget } from 'three';
import { bakeFloorArrays, type FloorArrays, type FloorSource } from './floor-arrays.ts';

for (const layers of [1, 4, 16]) {
  void test(`a ${layers}-layer floor generates both mip chains once, after their final layer`, (): void => {
    const sources: FloorSource[] = Array.from({ length: layers }, (): FloorSource => ({ colour: new Texture(), normal: null, orm: null }));
    const mipped: Texture[] = [];
    const drawn: number[] = [];
    let current: WebGLArrayRenderTarget | null = null;
    let layer: number = 0;
    const floor: FloorArrays = bakeFloorArrays({
      getRenderTarget: (): null => null,
      setRenderTarget(target: WebGLRenderTarget | WebGLRenderTarget<Texture[]> | null, index: number = 0): void {
        if (target === null) {
          current = null;
          return;
        }
        assert.ok(target instanceof WebGLArrayRenderTarget);
        assert.equal(target.texture.generateMipmaps, false);
        current = target;
        layer = index;
      },
      render(): void {
        assert.ok(current !== null);
        drawn.push(layer);
        if (current.texture.generateMipmaps) mipped.push(current.texture);
      },
    }, sources, 512);
    assert.equal(current, null);
    assert.deepEqual(drawn, sources.flatMap((_: FloorSource, index: number): number[] => [index, index]));
    assert.deepEqual(mipped, [floor.colour, floor.detail]);
    for (const texture of mipped) assert.equal(texture.minFilter, LinearMipmapLinearFilter);
    floor.dispose();
  });
}
