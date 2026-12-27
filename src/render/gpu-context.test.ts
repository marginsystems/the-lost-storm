import assert from 'node:assert/strict';
import { test } from 'node:test';
import { generationOf, protectRestoredContext, type ResourceContext } from './gpu-context.ts';

const make = (): object => ({});
const missing = (): void => assert.fail('restore listener did not run');

void test('cleanup after repeated resets skips only objects created in a retired context', (): void => {
  const canvas: EventTarget = new EventTarget();
  const released: (object | null)[] = [];
  const drop = (handle: object | null): void => void released.push(handle);
  const gl: ResourceContext = {
    canvas,
    createBuffer: make, deleteBuffer: drop,
    createFramebuffer: make, deleteFramebuffer: drop,
    createRenderbuffer: make, deleteRenderbuffer: drop,
    createTexture: make, deleteTexture: drop,
    createVertexArray: make, deleteVertexArray: drop,
  };
  const unknown: WebGLTexture | null = gl.createTexture();
  protectRestoredContext(gl);
  const create: typeof gl.createBuffer = gl.createBuffer;
  protectRestoredContext(gl);
  assert.equal(gl.createBuffer, create);
  const retire = (): (() => void) => {
    const buffer: WebGLBuffer | null = gl.createBuffer();
    const target: WebGLFramebuffer | null = gl.createFramebuffer();
    const depth: WebGLRenderbuffer | null = gl.createRenderbuffer();
    const map: WebGLTexture | null = gl.createTexture();
    const array: WebGLVertexArrayObject | null = gl.createVertexArray();
    return (): void => {
      gl.deleteBuffer(buffer);
      gl.deleteFramebuffer(target);
      gl.deleteRenderbuffer(depth);
      gl.deleteTexture(map);
      gl.deleteVertexArray(array);
    };
  };
  const before: () => void = retire();
  let during: () => void = missing;
  canvas.addEventListener('webglcontextrestored', (): void => { during = retire(); }, { once: true });
  canvas.dispatchEvent(new Event('webglcontextrestored'));
  before();
  assert.equal(released.length, 0);
  during();
  assert.equal(released.length, 5);
  const middle: () => void = retire();
  canvas.dispatchEvent(new Event('webglcontextrestored'));
  before();
  middle();
  assert.equal(released.length, 5);
  gl.deleteTexture(unknown);
  gl.deleteTexture(null);
  assert.equal(released[5], unknown);
  assert.equal(released[6], null);
  assert.equal(generationOf(canvas).value, 2);
});
