import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { SHADE_ACTIONS, SHADE_OBS } from '../../sim/rl/shade-contract.ts';
import type { ShadeNet } from '../../sim/rl/shade-net.ts';
import { readShadeNet, shadeChoice, shadeNetFits } from '../../sim/rl/shade-net.ts';
import { shippedShadeBrain } from './shade-model.ts';

const SHIPPED: Uint8Array = new Uint8Array(readFileSync('public/models/rl/shade-pilot.bin'));

void test('the shipped shade model fits the contract the game speaks and becomes a brain', (): void => {
  const net: ShadeNet = readShadeNet(SHIPPED);
  assert.ok(shadeNetFits(net));
  assert.notEqual(shippedShadeBrain(Buffer.from(SHIPPED).toString('base64')), null);
});

void test('the shipped shade model only ever picks an action the mask allows', (): void => {
  const net: ShadeNet = readShadeNet(SHIPPED);
  const guardOnly: Uint8Array = new Uint8Array(SHADE_ACTIONS);
  guardOnly[0] = 1;
  assert.equal(shadeChoice(net, new Float32Array(SHADE_OBS).fill(0.5), guardOnly), 0);
});
