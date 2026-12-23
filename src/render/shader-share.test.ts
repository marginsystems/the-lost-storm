import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { FramePacer } from './paced-work.ts';
import type { ShaderShare, ShadersLeft } from './shader-share.ts';
import { createShaderShare, lastShaders, SHADER_SHARE } from './shader-share.ts';

function turn(): Promise<void> {
  return new Promise<void>((resolve: () => void): void => void setImmediate(resolve));
}

async function turns(count: number): Promise<void> {
  if (count === 0) return;
  await turn();
  await turns(count - 1);
}

const PACER: FramePacer = { now: (): number => 0, next: turn };

void test('no share of the shaders is counted before all of them are asked for', (): void => {
  let left: number = 3;
  const shaders: ShaderShare = createShaderShare((): number => left);
  left = 1;
  assert.equal(shaders.share(), 0);
  left = 10;
  shaders.allAsked();
  assert.equal(shaders.share(), 0);
  left = 4;
  assert.equal(shaders.share(), 0.6);
  left = 0;
  assert.equal(shaders.share(), 1);
});

void test('with every shader already built the share is whole at once', (): void => {
  const shaders: ShaderShare = createShaderShare((): number => 0);
  shaders.allAsked();
  assert.equal(shaders.share(), 1);
});

void test('the last shaders of a load are reported one by one as they are built and used, not only at the end', async (): Promise<void> => {
  let compiling: number = 12;
  let unused: number = 12;
  const seen: number[] = [];
  const build = async (): Promise<void> => {
    await turn();
    if (compiling > 0) compiling -= 1;
    else unused -= 1;
    if (unused > 0) await build();
  };
  await lastShaders(build, (): ShadersLeft => ({ compiling, unused }), (done: number, total: number): void => void seen.push(done / total), PACER);
  assert.equal(seen[0], 0);
  assert.equal(seen.at(-1), 1);
  assert.ok(new Set<number>(seen).size >= 6, seen.join(' '));
  for (let at: number = 1; at < seen.length; at += 1) assert.ok((seen[at] ?? 0) >= (seen[at - 1] ?? 0), seen.join(' '));
});

void test('a last stretch that fails stops being watched', async (): Promise<void> => {
  let looks: number = 0;
  const left = (): ShadersLeft => {
    looks += 1;
    return { compiling: 1, unused: 0 };
  };
  await assert.rejects(lastShaders((): Promise<void> => Promise.reject(new Error('the context is gone')), left, (): void => undefined, PACER));
  const after: number = looks;
  await turns(SHADER_SHARE.everyFrames * 3);
  assert.equal(looks, after);
});
