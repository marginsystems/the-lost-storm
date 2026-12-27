import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { PerfWindowBody } from '../backend/api.ts';
import { createFrameSampler, type FrameSampler } from './frame-sampler.ts';
import { createSceneGaps, type GapSummary, type SceneGaps } from './scene-gaps.ts';

interface Capture {
  readonly gaps: SceneGaps;
  readonly sampler: FrameSampler;
  readonly windows: PerfWindowBody[];
  readonly summaries: GapSummary[];
}

function capture(): Capture {
  const windows: PerfWindowBody[] = [];
  const summaries: GapSummary[] = [];
  const gaps: SceneGaps = createSceneGaps((report: PerfWindowBody, summary: GapSummary): void => {
    assert.equal(report.over[2], summary.total);
    assert.equal(summary.total, summary.late + summary.busy + summary.deferred + summary.other);
    summaries.push(summary);
  });
  const sampler: FrameSampler = createFrameSampler((report: PerfWindowBody): void => {
    windows.push(report);
  }, gaps);
  return { gaps, sampler, windows, summaries };
}

function fill(sampler: FrameSampler, start: number, zone: string): void {
  for (let i: number = 0; i <= 12; i += 1) sampler.frame(start + i * 10, true, zone, 0);
}

void test('a gap belongs to the work and callback delay before the next scene, including intervening GPU deferrals', (): void => {
  const { gaps, sampler, summaries } = capture();
  fill(sampler, 0, 'lava');
  sampler.frame(220, true, 'lava', 2, false, 353);
  sampler.worked(6, 1);
  gaps.resized(351);
  sampler.frame(370, true, 'lava', 2);
  sampler.worked(94, 2);
  sampler.frame(500, true, 'lava', 2);
  sampler.worked(3, 2);
  sampler.frame(530, true, 'lava', 2, true, 531);
  sampler.worked(4, 3);
  sampler.frame(590, true, 'lava', 2, true, 597);
  sampler.worked(3, 4);
  sampler.frame(687, true, 'lava', 2);
  sampler.worked(3, 1);
  sampler.frame(790, true, 'lava', 2);
  sampler.end(800, 'left');
  assert.deepEqual(summaries, [{
    total: 4, late: 1, busy: 1, deferred: 1, other: 1, resized: 1, entry: 0,
    worst: { ms: 187, lag: 7, work: 10, queued: 4, skipped: 2 },
  }]);
});

void test('diagnostics preserve timed windows and direct zone transitions but exclude hidden time and discarded short windows', (): void => {
  const { sampler, windows, summaries } = capture();
  const plain: PerfWindowBody[] = [];
  const control: FrameSampler = createFrameSampler((sample: PerfWindowBody): void => {
    plain.push(sample);
  });
  for (const recorder of [sampler, control]) {
    recorder.frame(0, true, 'short', 0);
    recorder.frame(200, true, 'short', 1);
    fill(recorder, 300, 'lava');
    recorder.frame(450, false, 'lava', 0);
    recorder.frame(2000, true, 'lava', 0);
    recorder.hidden();
    fill(recorder, 5100, 'lava');
    recorder.frame(65_100, true, 'lava', 0, false, 65_200);
    recorder.worked(6, 2);
    fill(recorder, 65_240, 'lava');
    fill(recorder, 72_000, 'town');
    recorder.end(73_000, 'left');
  }
  assert.deepEqual(windows, plain);
  assert.deepEqual(summaries.map((s: GapSummary): number[] => [s.total, s.late, s.entry]), [[1, 0, 0], [1, 1, 0], [1, 0, 1]]);
});
