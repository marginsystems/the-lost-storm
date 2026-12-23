import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SPARK_SPRAY, sparkWidth } from './spark-spray.ts';

void test('a slow spark is as slim for its length as a fast one, and never a stub', (): void => {
  for (const pace of [1.8, 2.6, 4, 7, 11]) {
    const width: number = sparkWidth(SPARK_SPRAY.largest, pace);
    assert.ok(width / (width + pace * SPARK_SPRAY.stretch) <= SPARK_SPRAY.slender, `${width} wide at ${pace} m/s`);
  }
});

void test('a spark keeps a width that still shows, and a big burst never makes it thick', (): void => {
  assert.equal(sparkWidth(0.01, 9), SPARK_SPRAY.thinnest);
  assert.equal(sparkWidth(0.3, 0), SPARK_SPRAY.thinnest);
  assert.equal(sparkWidth(5, 12), SPARK_SPRAY.thickest);
  assert.ok(sparkWidth(0.2, 9) < sparkWidth(0.27, 9));
});
