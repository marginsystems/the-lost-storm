import assert from 'node:assert/strict';
import { test } from 'node:test';
import { missingLines, threeSource } from '../../test/three-source-support.ts';
import type { LinkContext, Linking } from './link-ready.ts';
import { installLinkReady, LINK_READY } from './link-ready.ts';

interface FakeFence {
  done: boolean;
}

interface FakeContext extends LinkContext {
  lost: boolean;
  flushes: number;
  readonly fences: FakeFence[];
  readonly linked: WebGLProgram[];
  readonly asked: number[];
}

const LINK_STATUS: number = 0x8b82;

function fakeContext(native: object | null, fencing: boolean = true): FakeContext {
  const made: FakeContext = {
    SYNC_GPU_COMMANDS_COMPLETE: 1,
    SYNC_STATUS: 2,
    SIGNALED: 3,
    UNSIGNALED: 4,
    lost: false,
    flushes: 0,
    fences: [],
    linked: [],
    asked: [],
    isContextLost: (): boolean => made.lost,
    fenceSync: (): WebGLSync | null => {
      if (!fencing) return null;
      const fence: FakeFence = { done: false };
      made.fences.push(fence);
      return fence;
    },
    getSyncParameter: (sync: WebGLSync): unknown => (made.fences.some((fence: FakeFence): boolean => fence === sync && fence.done) ? made.SIGNALED : made.UNSIGNALED),
    deleteSync: (): void => undefined,
    flush: (): void => {
      made.flushes += 1;
    },
    getExtension: (name: string): unknown => (name === LINK_READY.extension ? native : null),
    linkProgram: (program: WebGLProgram): void => {
      made.linked.push(program);
    },
    getProgramParameter: (_program: WebGLProgram, pname: number): unknown => {
      made.asked.push(pname);
      return true;
    },
  };
  return made;
}

function finish(context: FakeContext, count: number): void {
  for (const fence of context.fences.slice(0, count)) fence.done = true;
}

void test('a browser that reports finished programs itself is left alone', (): void => {
  const native: object = {};
  const context: FakeContext = fakeContext(native);
  assert.equal(installLinkReady(context), null);
  assert.equal(context.getExtension(LINK_READY.extension), native);
  context.linkProgram({});
  assert.equal(context.fences.length, 0);
});

void test('without that report, programs are ready once the browser has linked all it was given', async (): Promise<void> => {
  const context: FakeContext = fakeContext(null);
  const linking: Linking | null = installLinkReady(context);
  assert.ok(linking !== null);
  assert.equal(linking(), 0);
  assert.notEqual(context.getExtension(LINK_READY.extension), null);
  assert.equal(context.getExtension('OES_other'), null);
  const [first, second, third]: readonly [WebGLProgram, WebGLProgram, WebGLProgram] = [{}, {}, {}];
  context.linkProgram(first);
  context.linkProgram(second);
  assert.equal(linking(), 2);
  await Promise.resolve();
  assert.equal(context.flushes, 1);
  context.linkProgram(third);
  await Promise.resolve();
  assert.deepEqual(context.linked, [first, second, third]);
  assert.equal(context.flushes, 2);
  assert.equal(linking(), 3);
  assert.equal(context.getProgramParameter(first, LINK_READY.completionStatus), false);
  finish(context, 1);
  assert.equal(linking(), 1);
  assert.equal(context.getProgramParameter(first, LINK_READY.completionStatus), false);
  finish(context, 2);
  assert.equal(context.getProgramParameter(first, LINK_READY.completionStatus), true);
  assert.equal(context.getProgramParameter(second, LINK_READY.completionStatus), true);
  assert.deepEqual(context.asked, []);
});

void test('every other question about a program still goes to the browser', (): void => {
  const context: FakeContext = fakeContext(null);
  installLinkReady(context);
  assert.equal(context.getProgramParameter({}, LINK_STATUS), true);
  assert.deepEqual(context.asked, [LINK_STATUS]);
});

void test('a lost context, or a browser that gives no fence, never leaves the game waiting', async (): Promise<void> => {
  const lost: FakeContext = fakeContext(null);
  installLinkReady(lost);
  lost.linkProgram({});
  await Promise.resolve();
  lost.lost = true;
  assert.equal(lost.getProgramParameter({}, LINK_READY.completionStatus), true);
  const fenceless: FakeContext = fakeContext(null, false);
  installLinkReady(fenceless);
  fenceless.linkProgram({});
  await Promise.resolve();
  assert.equal(fenceless.getProgramParameter({}, LINK_READY.completionStatus), true);
});

void test('three still asks for the extension when it builds a program, not when the renderer starts, and reads readiness through the context', (): void => {
  const program: string = threeSource('renderers', 'webgl', 'WebGLProgram.js');
  assert.deepEqual(missingLines(program, ['const COMPLETION_STATUS_KHR = 0x91B1;', 'gl.linkProgram( program );', 'let programReady = ( parameters.rendererExtensionParallelShaderCompile === false );', 'programReady = gl.getProgramParameter( program, COMPLETION_STATUS_KHR );']), []);
  assert.deepEqual(missingLines(threeSource('renderers', 'webgl', 'WebGLPrograms.js'), ["rendererExtensionParallelShaderCompile: extensions.has( 'KHR_parallel_shader_compile' ),"]), []);
  const extensions: string = threeSource('renderers', 'webgl', 'WebGLExtensions.js');
  assert.deepEqual(missingLines(extensions, ['const extension = gl.getExtension( name );']), []);
  assert.equal(extensions.includes(LINK_READY.extension), false);
});
