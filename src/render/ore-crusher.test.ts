import assert from 'node:assert/strict';
import { test } from 'node:test';
import { crusherCues, crusherMotion } from './ore-crusher.ts';
import { Group } from 'three';
import { DRIVE, oreFeed } from './ore-feed.ts';

void test('opposing rolls stay meshed with the half-size pinion', () => {
  for (let i = 0; i <= 300; i++) {
    const { left, right, motor } = crusherMotion(i / 20);
    assert.ok(Math.abs(left + right - Math.PI / 36) < 1e-10);
    assert.ok(Math.abs(2 * left + motor - Math.PI / 18) < 1e-10);
  }
});

void test('each ore charge breaks once and spills after passing the rolls', () => {
  for (const fps of [15, 24, 60, 144]) {
    const hits: number[] = [];
    const spills: number[] = [];
    for (let frame = 1; frame <= 15 * fps; frame++) {
      const now = frame / fps;
      for (const cue of crusherCues((frame - 1) / fps, now, { x: 0, z: 0 })) {
        if (cue.type === 'crusher_break') hits.push(now);
        if (cue.type === 'crusher_spill') spills.push(now);
      }
    }
    assert.equal(hits.length, 5);
    assert.equal(spills.length, 5);
    hits.forEach((t, i) => {
      assert.ok(Math.abs(t - DRIVE.hit - i * DRIVE.period) <= 1 / fps + 1e-10);
      assert.ok((spills[i] ?? 0) > t);
    });
  }
});

void test('the smooth ore shell gives way to broken pieces only on impact and resets on reuse', () => {
  const root = new Group();
  const ore = new Group();
  const shell = new Group();
  shell.name = 'nodule';
  const shard = new Group();
  ore.add(shell, shard);
  root.add(ore);
  const feed = oreFeed(root, ore);
  const second = root.children.find((part) => part instanceof Group && part !== ore);
  assert.ok(second);
  feed.update(0);
  assert.equal(second.visible, false);
  feed.update(DRIVE.period + 0.1);
  assert.equal(second.visible, true);
  for (const time of [0, 2 * DRIVE.period]) {
    feed.update(time + DRIVE.hit - 0.01);
    assert.equal(shell.visible, true);
    assert.equal(shard.visible, false);
    feed.update(time + DRIVE.hit + 0.01);
    assert.equal(shell.visible, false);
    assert.equal(shard.visible, true);
  }
  feed.dispose();
});
