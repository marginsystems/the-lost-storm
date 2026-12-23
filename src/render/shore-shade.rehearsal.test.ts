import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BoxGeometry, InstancedMesh } from 'three';
import type { Camera, Color, Object3D, WebGLRenderTarget } from 'three';
import type { DryRenderer } from '../three-kit/dry-draw.ts';
import { compileWhatDraws } from '../three-kit/dry-draw.ts';
import { createShoreMirror } from './shore-mirror.ts';
import { createShoreShade } from './shore-shade.ts';
import type { ShadeRenderer, ShoreShade } from './shore-shade.ts';

type Rehearsed = ShadeRenderer & DryRenderer;

interface Counted {
  readonly renderer: Rehearsed;
  readonly drawn: Object3D[];
  readonly compiled: Object3D[];
}

function counted(): Counted {
  const drawn: Object3D[] = [];
  const compiled: Object3D[] = [];
  let target: WebGLRenderTarget | null = null;
  const renderer: Rehearsed = {
    autoClear: false,
    clear: (): void => undefined,
    compileAsync: (scene: Object3D): Promise<Object3D> => {
      compiled.push(scene);
      return Promise.resolve(scene);
    },
    getClearAlpha: (): number => 1,
    getClearColor: (into: Color): Color => into.set(0x223344),
    getRenderTarget: (): WebGLRenderTarget | null => target,
    render: (scene: Object3D, _camera: Camera): void => void drawn.push(scene),
    setClearColor: (): void => undefined,
    setRenderTarget: (next: WebGLRenderTarget | null): void => {
      target = next;
    },
  };
  return { renderer, drawn, compiled };
}

function skipNothing(): boolean {
  return false;
}

const makers: Readonly<Record<string, () => Pick<ShoreShade, 'bake' | 'cast' | 'dispose'>>> = {
  shade: (): ShoreShade => createShoreShade(false),
  mirror: (): Pick<ShoreShade, 'bake' | 'cast' | 'dispose'> => createShoreMirror(false),
};

for (const [name, make] of Object.entries(makers)) {
  void test(`the shore's ${name} builds its shaders in a rehearsal and is still drawn once for real`, async (): Promise<void> => {
    const { renderer, drawn, compiled }: Counted = counted();
    const baked: Pick<ShoreShade, 'bake' | 'cast' | 'dispose'> = make();
    baked.cast([new InstancedMesh(new BoxGeometry(), undefined, 2)]);
    await compileWhatDraws(renderer, skipNothing, (): void => void baked.bake(renderer));
    assert.deepEqual([compiled.length, drawn.length], [1, 0]);
    assert.equal(baked.bake(renderer), true);
    assert.equal(baked.bake(renderer), false);
    assert.equal(drawn.length, 1);
    baked.dispose();
  });
}
