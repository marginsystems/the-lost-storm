import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fightArgs, fightBrowserFlags, fightRenderer } from './fight-bench-report.ts';

void test('the Windows GPU machine launches muted windowed Chrome with its native backend', (): void => {
  const args = fightArgs([], { OS: 'Windows_NT', MERGESTORM_BOX: '1' });
  assert.equal(args.nvidia, true);
  assert.match(args.chrome, /chrome\.exe$/);
  assert.deepEqual(fightBrowserFlags('win32', args.nvidia), ['--mute-audio']);
  assert.deepEqual(fightBrowserFlags('darwin', false), ['--mute-audio', '--headless=new', '--use-angle=metal']);
  assert.equal(fightArgs(['--nvidia', '--chrome', 'custom'], {}).chrome, 'custom');
  assert.equal(fightArgs(['--nvidia'], {}).nvidia, true);
});

void test('a requested NVIDIA run cannot report a software or unknown renderer as hardware', (): void => {
  const l4: string = 'ANGLE (NVIDIA, NVIDIA L4 Direct3D11 vs_5_0 ps_5_0, D3D11)';
  assert.equal(fightRenderer(l4, true), l4);
  for (const fallback of [null, '', 'Apple M3', 'ANGLE (Google, SwiftShader)', 'NVIDIA via software']) {
    assert.throws((): string => fightRenderer(fallback, true), /NVIDIA hardware/);
  }
  assert.equal(fightRenderer('Apple M3', false), 'Apple M3');
});
