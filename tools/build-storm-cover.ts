import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { STORM_BANKS, stormBank } from './storm-clouds.ts';
import type { Picture, StormPlan } from './storm-clouds.ts';

const BUILD = { folder: 'src/cover', quality: '88', alphaQuality: '74', effort: '6' } as const;

function portableMap({ width, height, pixels }: Picture): Buffer {
  return Buffer.concat([Buffer.from(`P7\nWIDTH ${width}\nHEIGHT ${height}\nDEPTH 4\nMAXVAL 255\nTUPLTYPE RGB_ALPHA\nENDHDR\n`), pixels]);
}

function shrunk(plan: StormPlan, by: number): StormPlan {
  return { ...plan, width: Math.round(plan.width / by), height: Math.round(plan.height / by), rows: Math.round(plan.rows / by), slices: Math.round(plan.slices / by) };
}

const [folder = BUILD.folder, shrink = '1'] = process.argv.slice(2);
const work: string = mkdtempSync(join(tmpdir(), 'storm-cover-'));
try {
  for (const side of ['left', 'right'] as const) {
    const source: string = join(work, `${side}.pam`);
    const target: string = join(folder, `storm-${side}.webp`);
    writeFileSync(source, portableMap(stormBank(shrunk(STORM_BANKS[side], Number(shrink)))));
    execFileSync('cwebp', ['-quiet', '-q', BUILD.quality, '-alpha_q', BUILD.alphaQuality, '-alpha_filter', 'best', '-m', BUILD.effort, '-sharp_yuv', source, '-o', target]);
    console.log(target);
  }
} finally {
  rmSync(work, { recursive: true, force: true });
}
