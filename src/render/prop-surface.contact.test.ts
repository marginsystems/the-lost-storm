import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { IUniform } from 'three';
import { ShaderLib } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, ZoneDef } from '../../sim/content/types.ts';
import { patchPropShader, PROP_SURFACE, propLookKey, propUniforms } from './prop-surface.ts';
import type { PropLook, ShaderSource } from './prop-surface.ts';
import { looseDressing, propDressing } from './surfaces.ts';
import { LIFT_UNIFORMS, useTerrain } from './terrain-lift.ts';

const TRIPLANAR: PropLook = { tileMetres: 2, wet: 0.7, ground: 0, lift: true };
const OWN_UVS: PropLook = { tileMetres: null, wet: 0.7, ground: 0, lift: true };
const FLAT_STAGE: PropLook = { tileMetres: 2, wet: 0.7, ground: 0 };

function physical(): ShaderSource {
  const uniforms: Record<string, IUniform> = {};
  return { vertexShader: ShaderLib.physical.vertexShader, fragmentShader: ShaderLib.physical.fragmentShader, uniforms };
}

void test('prop surface binds shared terrain lift uniforms and grounds contact darkening against local terrain height', (): void => {
  for (const look of [TRIPLANAR, OWN_UVS]) {
    const shader: ShaderSource = physical();
    patchPropShader(shader, look);
    assert.equal(shader.uniforms['uLiftMap'], LIFT_UNIFORMS.uLiftMap);
    assert.equal(shader.uniforms['uLiftArea'], LIFT_UNIFORMS.uLiftArea);
    assert.equal(shader.uniforms['uLiftOn'], LIFT_UNIFORMS.uLiftOn);
    assert.equal(shader.uniforms['uPropLift']?.value, 1);
    assert.match(shader.fragmentShader, /float liftOf\(vec2 xz\)/);
    assert.match(shader.fragmentShader, /float propFloor = uPropGround \+ \( uPropLift > 0\.5 && uLiftOn > 0\.5 \? liftOf\( vPropWorld\.xz \) : 0\.0 \);/);
    assert.match(shader.fragmentShader, /float propSkirt =/);
    assert.match(shader.fragmentShader, new RegExp(`roughnessFactor, ${PROP_SURFACE.skirtRoughness}, propSkirt`));
  }
});

void test('props without terrain lift default uPropLift to zero so lobby and void props never sample stale zone lift', (): void => {
  assert.equal(propUniforms(FLAT_STAGE).uPropLift.value, 0);
  assert.equal(propUniforms(TRIPLANAR).uPropLift.value, 1);
  const content: Content = loadContent();
  const hideout: ZoneDef | undefined = content.zones.get('hideout');
  const voidZone: ZoneDef | undefined = [...content.zones.values()].find((zone: ZoneDef): boolean => zone.kind === 'void');
  assert.ok(hideout !== undefined && voidZone !== undefined);
  assert.equal(propDressing(hideout).lift, true);
  assert.equal(looseDressing(hideout).lift, true);
  assert.equal(propDressing(voidZone).lift, false);
  assert.equal(looseDressing(voidZone).lift, false);
  useTerrain(hideout, content.props);
  assert.equal(LIFT_UNIFORMS.uLiftOn.value, 1);
  useTerrain(voidZone, content.props);
  assert.equal(LIFT_UNIFORMS.uLiftOn.value, 0);
});

void test('a prop of a lit area shares its program with every other one there, and never with one under a far lamp', (): void => {
  assert.equal(propLookKey(TRIPLANAR), 'prop-look-triplanar-near');
  assert.equal(propLookKey({ ...TRIPLANAR, tileMetres: 5, wet: 0, ground: 3 }), propLookKey(TRIPLANAR));
  assert.equal(propLookKey(OWN_UVS), 'prop-look-near');
  assert.equal(propLookKey(FLAT_STAGE), 'prop-look-triplanar');
});

void test('a face open to the sky keeps most of its light near the ground, a side keeps the full contact shade', (): void => {
  for (const look of [TRIPLANAR, OWN_UVS]) {
    const shader: ShaderSource = physical();
    patchPropShader(shader, look);
    const shade: number = shader.fragmentShader.indexOf('float propContact = mix(');
    const open: number = shader.fragmentShader.indexOf(`propContact = mix( propContact, 1.0, propTop * propTop * ${PROP_SURFACE.contactOpen} );`);
    const used: number = shader.fragmentShader.indexOf('* propContact *');
    assert.ok(shade > 0 && open > shade && used > open);
  }
  const open: number = PROP_SURFACE.contactOpen;
  assert.ok(open > 0.5 && open < 1);
});
