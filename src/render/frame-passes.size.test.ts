import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PerspectiveCamera, Scene } from 'three';
import { sizePasses } from './frame-passes.ts';
import { scenePass } from './scene-pass.ts';

void test('a repeated resize leaves every pass alone and a change of size and density reaches it once', (): void => {
  const { pass, target } = scenePass(new Scene(), new PerspectiveCamera(), 4, true);
  const calls: number[][] = [];
  const composer = {
    setSize(width: number, height: number): void {
      calls.push([width, height]);
      pass.setSize(width, height);
    },
  };
  sizePasses(composer, target, 1728, 918, 2);
  sizePasses(composer, target, 1728, 918, 2);
  sizePasses(composer, target, 3456, 1836, 1);
  assert.deepEqual(calls, [[3456, 1836]]);
  sizePasses(composer, target, 1024, 768, 1.5);
  sizePasses(composer, target, 1024, 768, 1.5);
  sizePasses(composer, target, 1024, 768, 1.25);
  assert.deepEqual(calls, [[3456, 1836], [1536, 1152], [1280, 960]]);
  assert.equal(target.samples, 4);
  const rebuilt = scenePass(new Scene(), new PerspectiveCamera(), 4, true);
  sizePasses(rebuilt.pass, rebuilt.target, 1024, 768, 1.25);
  assert.deepEqual([rebuilt.target.width, rebuilt.target.height], [1280, 960]);
  rebuilt.pass.dispose();
  pass.dispose();
});
