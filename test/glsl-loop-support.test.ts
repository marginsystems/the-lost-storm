import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fullSizeReads } from './glsl-loop-support.ts';

const HEAD: string = 'uniform sampler2D stone;\nvec4 stoneAt( vec2 uv ) { return texture( stone, uv ); }\n';

function main(body: string): string {
  return `${HEAD}void main() {\n${body}\n}`;
}

function sizes(body: string): number {
  return fullSizeReads(main(body)).length;
}

void test('a read in a loop that some pixels leave early is found, also through the function that makes it', (): void => {
  assert.equal(sizes('for ( int i = 0; i < 4; i ++ ) { if ( w[ i ] <= 0.0 ) continue; c += texture( stone, uv ); }'), 1);
  assert.equal(sizes('for ( int i = 0; i < 4; i ++ ) { if ( w[ i ] <= 0.0 ) { continue; } c += stoneAt( uv ); }'), 1);
  assert.equal(sizes('for ( int i = 0; i < 4; i ++ ) { if ( float( i ) >= count ) break; c += texture2D( stone, uv ); }'), 1);
  assert.equal(sizes('for ( int i = 0; i < 4; i ++ ) { for ( int j = 0; j < 4; j ++ ) c += stoneAt( uv ); if ( c.a > 1.0 ) discard; }'), 1);
  assert.match(fullSizeReads(main('for ( int i = 0; i < 4; i ++ ) { if ( w[ i ] <= 0.0 ) continue; c += stoneAt( uv ); }'))[0] ?? '', /^stone is read at full size/);
});

void test('a read that names its size, or stands in a loop every pixel runs to the end, is left alone', (): void => {
  assert.equal(sizes('for ( int i = 0; i < 4; i ++ ) { if ( w[ i ] <= 0.0 ) continue; c += textureLod( stone, uv, level ); }'), 0);
  assert.equal(sizes('for ( int i = 0; i < 4; i ++ ) { if ( w[ i ] <= 0.0 ) continue; c += textureGrad( stone, uv, dx, dy ); }'), 0);
  assert.equal(sizes('for ( int i = 0; i < 4; i ++ ) { c += stoneAt( uv ); }'), 0);
  assert.equal(sizes('for ( int i = 0; i < 4; i ++ ) { c += stoneAt( uv ); continue; }'), 0);
  assert.equal(sizes('vec4 c = stoneAt( uv ); for ( int i = 0; i < 4; i ++ ) { if ( w[ i ] <= 0.0 ) continue; d += w[ i ]; }'), 0);
});

function inner(exit: string): string {
  return `for ( int i = 0; i < 4; i ++ ) { c += stoneAt( uv ); for ( int j = 0; j < 4; j ++ ) { if ( w[ j ] <= 0.0 ) ${exit}; d += w[ j ]; } }`;
}

void test('an early end inside a loop belongs to that loop, and a discard to every loop around it', (): void => {
  assert.equal(sizes(inner('continue')), 0);
  assert.equal(sizes(inner('break')), 0);
  assert.equal(sizes(inner('discard')), 1);
  assert.equal(sizes('for ( int i = 0; i < 4; i ++ ) { switch ( i ) { case 0: if ( a ) break; default: d += 1.0; } c += stoneAt( uv ); }'), 0);
});

void test('a function whose head stands in both branches of a condition does not hide the ones after it', (): void => {
  const split: string = '#ifdef USE_A\nvoid shade( vec3 a ) {\n#else\nvoid shade( vec2 a ) {\n#endif\n  float b = 1.0;\n}\n';
  assert.equal(fullSizeReads(`${split}${main('for ( int i = 0; i < 4; i ++ ) { if ( w[ i ] <= 0.0 ) continue; c += stoneAt( uv ); }')}`).length, 1);
});
