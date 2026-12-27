import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDpsMeter, DPS_METER } from './dps-meter.ts';

const SAMPLE_COUNT: number = 1200;
const STEP_MS: number = 50;
const DAMAGE: number = 10;

void test('dps meter preserves exact windowed averages across head-pointer compaction and same-tick coalescing', (): void => {
  const meter = createDpsMeter();
  let now: number = 1_000;
  for (let index: number = 0; index < SAMPLE_COUNT; index += 1) {
    meter.record(now, DAMAGE);
    meter.record(now, DAMAGE);
    now += STEP_MS;
  }
  const checkAt: number = now - STEP_MS;
  const reading = meter.reading(checkAt);
  assert.ok(reading !== null);
  const shortTicks: number = Math.floor(DPS_METER.shortMs / STEP_MS) + 1;
  const mediumTicks: number = Math.floor(DPS_METER.mediumMs / STEP_MS) + 1;
  const expectedShort: number = (shortTicks * DAMAGE * 2) / (DPS_METER.shortMs / DPS_METER.msPerSecond);
  const expectedMedium: number = (mediumTicks * DAMAGE * 2) / (DPS_METER.mediumMs / DPS_METER.msPerSecond);
  const expectedMap: number = (SAMPLE_COUNT * DAMAGE * 2) / ((checkAt - 1_000) / DPS_METER.msPerSecond);
  assert.ok(Math.abs(reading.short - expectedShort) < 1e-6);
  assert.ok(Math.abs(reading.medium - expectedMedium) < 1e-6);
  assert.ok(Math.abs(reading.map - expectedMap) < 1e-6);
});
