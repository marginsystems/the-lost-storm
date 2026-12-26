import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Color } from 'three';
import { DEFAULT_GRADE } from '../../sim/content/parse-look.ts';
import { applyGrade, createGradeUniforms, GRADE } from './grade.ts';

function brightness(c: Color): number {
  const [r, g, b] = GRADE.luma;
  return c.r * r + c.g * g + c.b * b;
}

void test('the steel and copper tints preserve the luminance and distinct lighting of each zone', (): void => {
  const grade = createGradeUniforms();
  const shadow: Color = grade.gradeShadow.value;
  const fire: Color = grade.gradeHighlight.value;
  assert.ok(shadow.r < shadow.g && Math.abs(shadow.b - shadow.g) < 0.1);
  assert.ok(fire.r > fire.g && fire.g > fire.b);
  const before: Color = shadow.clone();
  applyGrade(grade, { ...DEFAULT_GRADE, shadowTint: '#ffe2aa', highlightTint: '#eceeff' });
  assert.ok(shadow.r > before.r && shadow.b < before.b);
  assert.ok(Math.abs(brightness(shadow) - 1) < 1e-6);
  assert.ok(Math.abs(brightness(fire) - 1) < 1e-6);
  applyGrade(grade, DEFAULT_GRADE);
  assert.deepEqual(shadow, before);
});
