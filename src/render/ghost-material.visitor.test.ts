import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Color, DoubleSide, MeshStandardMaterial, ShaderLib } from 'three';
import { unsafeGlsl } from '../../test/glsl-support.ts';
import { createGhostUniforms, createRigGlow, GHOST, makeGhost, VISITOR_SHADE, type VisitorFade } from './ghost-material.ts';

void test('visitors keep their independent fade, hover and strike lights without storm or boundary calculations', (): void => {
  const glow = createRigGlow();
  const fade: VisitorFade = { visitor: true, dissolve: { value: 1 } };
  const body: MeshStandardMaterial = new MeshStandardMaterial({ side: DoubleSide });
  makeGhost(body, glow, fade);
  const uniforms: Record<string, unknown> = {};
  const shader = { ...ShaderLib.standard, uniforms };
  const compile: unknown = Reflect.get(body, 'onBeforeCompile');
  assert.ok(typeof compile === 'function');
  Reflect.apply(compile, body, [shader]);

  assert.equal(body.customProgramCacheKey(), GHOST.visitorKey);
  assert.equal(body.transparent && body.depthWrite && body.forceSinglePass, true);
  assert.equal(body.side, DoubleSide);
  assert.equal(shader.vertexShader, ShaderLib.standard.vertexShader);
  assert.doesNotMatch(shader.fragmentShader, /vGhostWorld|stormNoise|uGhostStorm|uGhostBound|uGhostTint/);
  assert.ok(shader.fragmentShader.includes(VISITOR_SHADE));
  assert.deepEqual(unsafeGlsl(VISITOR_SHADE), []);
  assert.ok(VISITOR_SHADE.includes('diffuseColor.a *= clamp( 1.0 - uGhostDissolve, 0.0, 1.0 )'));
  assert.ok(VISITOR_SHADE.includes(`if (diffuseColor.a < ${GHOST.vanish.toFixed(3)}) discard;`));
  assert.equal(uniforms['uGhostDissolve'], fade.dissolve);
  assert.equal(uniforms['uFlash'], glow.flash);
  assert.equal(uniforms['uFlashFrom'], glow.from);
  assert.equal(uniforms['uFlashLift'], glow.lift);
  assert.equal(uniforms['uHover'], glow.hover);
});

void test('visitor Wheelsteel keeps its heat and a resting ghost keeps its storm program', (): void => {
  const steel = new MeshStandardMaterial({ name: 'Wheelsteel' });
  const ghost = new MeshStandardMaterial();
  const glow = createRigGlow();
  makeGhost(steel, glow, { visitor: true, dissolve: { value: 0 } });
  makeGhost(ghost, glow, createGhostUniforms(new Color(), 0));
  const shader = { ...ShaderLib.standard, uniforms: {} };
  const compile: unknown = Reflect.get(steel, 'onBeforeCompile');
  assert.ok(typeof compile === 'function');
  Reflect.apply(compile, steel, [shader]);
  assert.ok(shader.fragmentShader.includes('firelight * hot'));
  assert.ok(shader.fragmentShader.includes('uGhostDissolve'));
  assert.notEqual(steel.customProgramCacheKey(), GHOST.visitorKey);
  assert.notEqual(steel.customProgramCacheKey(), ghost.customProgramCacheKey());
  assert.equal(ghost.customProgramCacheKey(), GHOST.programKey);
});
