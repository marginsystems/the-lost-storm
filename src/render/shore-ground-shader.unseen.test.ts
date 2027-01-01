import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SHORE_GROUND_LOOK, shoreGroundParts } from './shore-ground-shader.ts';
import { SHORE_SEA_LOOK, shoreSeaParts } from './shore-sea-shader.ts';

interface Layer {
  readonly share: string;
  readonly over: string;
  readonly pictures: readonly string[];
  readonly bare: string;
}

const LAYERS: readonly Layer[] = [
  { share: 'pebbleShare', over: 'pebbles', pictures: ['uPebbleColor', 'uPebbleNormal'], bare: 'ground *= 1.0 - 0.45 * pebbleShare;' },
  { share: 'road', over: 'paved', pictures: ['uRoadColor', 'uRoadNormal'], bare: 'ground *= 1.0 - 0.35 * road;' },
];

const SLOPES: RegExp = /dFdx|dFdy|fwidth|texture2D/;

function branch(text: string, opening: string, end: string = '\n}\n'): readonly [string, string] {
  const from: number = text.indexOf(opening);
  assert.ok(from >= 0, opening);
  const [inside, other]: readonly string[] = text.slice(from, text.indexOf(end, from)).split(`${end.slice(0, -1)} else {\n`);
  return [inside ?? '', other ?? ''];
}

for (const layer of LAYERS) {
  void test(`${layer.over} read their pictures only where their share can show`, (): void => {
    const { surface } = shoreGroundParts();
    const from: number = surface.indexOf(`  if ( ${layer.share} > ${SHORE_GROUND_LOOK.over.seen} ) {`);
    assert.ok(from > 0);
    const [inside, other]: readonly string[] = surface.slice(from, surface.indexOf('\n  }\n', from)).split('\n  } else {\n');
    for (const picture of layer.pictures) {
      assert.ok((inside ?? '').includes(`SHORE_READ( ${picture}, `), picture);
      assert.equal(surface.split(picture).length, 2, picture);
    }
    assert.ok(surface.indexOf(`float ${layer.over} = 0.0;`) < from);
    assert.equal((other ?? '').trim(), layer.bare);
  });
}

void test('the floor of the sea is worked out only where the water still lets it through', (): void => {
  const { surface } = shoreGroundParts();
  const { swash } = SHORE_SEA_LOOK;
  const { deepTo, clearTo, shallowTo }: Readonly<Record<'deepTo' | 'clearTo' | 'shallowTo', number>> = SHORE_SEA_LOOK.water;
  assert.ok(surface.includes(`bool seaBed = seaAt > - ${deepTo};`));
  const [bed]: readonly [string, string] = branch(surface, 'if ( seaBed ) {');
  for (const picture of ['uSandColor', 'uSandNormal', 'uShelfColor', 'uShelfNormal', 'uPebbleColor', 'uPebbleNormal', 'uRoadColor', 'uRoadNormal']) {
    assert.ok(bed.includes(`SHORE_READ( ${picture}, `), picture);
    assert.equal(surface.split(picture).length, 2, picture);
  }
  assert.doesNotMatch(bed, SLOPES);
  assert.ok(swash.low + deepTo - swash.grain / 2 > swash.wet, 'the sea covers the ground whole there');
  assert.ok(deepTo > Math.max(clearTo, shallowTo));
});

void test('the edge of a pool is measured before the branch that lays it, so no slope is taken inside one', (): void => {
  const { surface } = shoreGroundParts();
  const soft: number = surface.indexOf('float poolSoft = ');
  const laid: number = surface.lastIndexOf('if ( seaBed ) {');
  assert.ok(soft > 0 && laid > soft);
  assert.doesNotMatch(branch(surface.slice(laid), 'if ( seaBed ) {')[0], SLOPES);
});

void test('without the fine detail every picture is read at the size it is seen at, and with it at its own slopes', (): void => {
  const { head, surface } = shoreGroundParts();
  const [fine, plain]: readonly string[] = head.slice(head.indexOf('#define SHORE_READ')).split('#else');
  assert.ok((fine ?? '').includes('textureGrad( map, at, across, down )'));
  assert.ok((plain ?? '').slice(0, 120).includes('textureLod( map, at, level )'));
  assert.ok(surface.includes('vec4 colourLevel = uColourLevel + shoreSpan;'));
  assert.ok(surface.includes('vec4 bumpLevel = uBumpLevel + shoreSpan;'));
});

void test('dry land past the highest wave skips the sea, and nothing of the sea could have reached it', (): void => {
  const { surface } = shoreSeaParts();
  const { swash, line, mist } = SHORE_SEA_LOOK;
  const [inside]: readonly [string, string] = branch(surface, `if ( seaAt < ${swash.reach} ) {`);
  assert.ok(swash.high + swash.grain / 2 < swash.reach);
  assert.ok(swash.reach + line.at - line.sway / 2 - line.ragged / 2 > mist.to + mist.sway / 2);
  assert.ok(inside.includes('  sea = smoothstep(') && inside.includes('  seaMist = smoothstep('));
  assert.ok(surface.indexOf('float sea = 0.0;') < surface.indexOf(inside) && surface.indexOf('float seaMist = 1.0;') < surface.indexOf(inside));
  assert.doesNotMatch(inside, SLOPES);
});
