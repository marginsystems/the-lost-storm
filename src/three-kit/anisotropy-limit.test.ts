import assert from 'node:assert/strict';
import { test } from 'node:test';
import { missingLines, threeFunction, threeSource } from '../../test/three-source-support.ts';
import { askAnisotropyLimit } from './anisotropy-limit.ts';

void test('the limit is asked of the renderer once', (): void => {
  let asked: number = 0;
  askAnisotropyLimit({
    capabilities: {
      getMaxAnisotropy: (): number => {
        asked += 1;
        return 16;
      },
    },
  });
  assert.equal(asked, 1);
});

void test('three still asks the driver for the limit only the first time and remembers the answer', (): void => {
  const ask: string = threeFunction(threeSource('renderers', 'webgl', 'WebGLCapabilities.js'), 'function getMaxAnisotropy()');
  assert.deepEqual(missingLines(ask, ['if ( maxAnisotropy !== undefined ) return maxAnisotropy;', 'maxAnisotropy = gl.getParameter( extension.MAX_TEXTURE_MAX_ANISOTROPY_EXT );']), []);
});

void test('three still needs the limit while it uploads a texture with anisotropy', (): void => {
  const set: string = threeFunction(threeSource('renderers', 'webgl', 'WebGLTextures.js'), 'function setTextureParameters(');
  assert.deepEqual(missingLines(set, ['Math.min( texture.anisotropy, capabilities.getMaxAnisotropy() )']), []);
});
