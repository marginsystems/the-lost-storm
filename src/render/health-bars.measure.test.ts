import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createPlateWidths, type PlateText, type PlateWidths } from './health-bars.ts';
import { NAME_PLATES, type NamePlate } from './name-plates.ts';

const minor: NamePlate = { name: 'Broken Vigil', color: '#fff', major: false };
const major: NamePlate = { ...minor, major: true };

void test('moving monsters with the same name and font share one measurement, even when their colours change', (): void => {
  const calls: string[] = [];
  const text: PlateText = {
    font: '',
    measureText(name: string): Pick<TextMetrics, 'width'> {
      calls.push(this.font + name);
      return { width: this.font === NAME_PLATES.majorFont ? 99.25 : 80.75 };
    },
  };
  const widths: PlateWidths = createPlateWidths();
  for (let frame: number = 0; frame < 120; frame += 1) {
    assert.equal(widths.width(text, minor), 80.75);
    assert.equal(widths.width(text, major), 99.25);
    assert.equal(widths.width(text, { ...minor, color: '#b78' }), 80.75);
  }
  assert.deepEqual(calls, [NAME_PLATES.minorFont + minor.name, NAME_PLATES.majorFont + major.name]);
});

void test('a different label is measured independently and a font change refreshes both sizes', (): void => {
  let width: number = 37.25;
  const text: PlateText = { font: '', measureText: (): Pick<TextMetrics, 'width'> => ({ width }) };
  const widths: PlateWidths = createPlateWidths();
  assert.equal(widths.width(text, minor), width);
  assert.equal(widths.width(text, major), width);
  width = 68.75;
  assert.equal(widths.width(text, { ...minor, name: 'The Grey Hammer' }), width);
  widths.reset();
  assert.equal(widths.width(text, major), width);
  assert.equal(widths.width(text, minor), width);
});
