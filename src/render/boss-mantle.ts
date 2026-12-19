import type { MonsterDef } from '../../sim/content/types.ts';
import { Goldsmith, type Inlay } from './inlay.ts';

export function forgeMantle({ form, metal, gem }: NonNullable<MonsterDef['crest']>): Inlay {
  const g: Goldsmith = new Goldsmith();
  for (const s of [-1, 1]) {
    const x: number = 0.58 * s;
    const bronze: string = '#745030';
    g.bar(bronze, 0.34 * s, 0.17, -0.08, 0.68, 0.14, 0.27, s * 0.18);
    g.bar(metal, 0.36 * s, 0.24, -0.08, 0.56, 0.04, 0.33, s * 0.18);
    g.gem(gem, 0.41 * s, 0.18, 0.085, 0.08, 0.11);
    g.bar(bronze, x, 0.19, -0.16, 0.14, 0.15, form === 'bell' || form === 'pipes' ? 1.39 : 0.53);
    switch (form) {
      case 'bell':
        for (const z of [-0.8, -0.4, 0, 0.4]) {
          g.socket(metal, x, 0.1, z, 0.08, 0.21, 0.28);
          g.gem(gem, x, -0.11, z, 0.07, 0.12);
        }
        break;
      case 'pipes':
        for (let i: number = 0; i < 4; i++) {
          g.socket(metal, x, 0.16, i * 0.34 - 0.8, 0.16, 0.13, 1 - 0.16 * i);
          g.socket(gem, x, 0.67 - i * 0.08, i * 0.34 - 0.8, 0.115, 0.115, 0.04);
        }
        break;
      case 'anchor':
        for (let i: number = 0; i < 6; i++) g.gem(i % 2 === 1 ? metal : gem, x + s * 0.07 * Math.sin(i), 0.29 - 0.17 * i, 0, 0.09, 0.14);
        g.gem(metal, x, -0.7, 0, 0.21, 0.25);
        break;
      case 'quill':
      case 'snowflake':
      case 'bolt':
        for (let i: number = 0; i < 5; i++) {
          const fan: number = 0.22 + i * 0.31;
          const width: number = form === 'bolt' ? 0.055 : 0.12;
          const length: number = form === 'snowflake' ? 0.49 : form === 'quill' ? 0.92 - i * 0.11 : i % 2 === 1 ? 0.32 : 0.78;
          g.gem(i % 2 === 1 ? gem : metal, s * (0.43 + 0.46 * Math.sin(fan)), Math.cos(fan) * 0.53, -0.39, width, length, -s * fan);
        }
        break;
      case 'sun':
        for (let i: number = 0; i < 5; i++) g.gem(i % 2 === 1 ? metal : gem, x, 0.27, i * 0.18 - 0.4, 0.13, 0.55 - Math.abs(2 - i) * 0.13, -s * 0.73);
        break;
      case 'candle':
        for (let i: number = 0; i < 3; i++) {
          g.socket(metal, x, 0.13, i * 0.3 - 0.38, 0.086, 0.12, 0.52 - i * 0.1);
          g.gem(gem, x, 0.53 - i * 0.05, i * 0.3 - 0.38, 0.08, 0.14);
        }
        break;
      case 'keys':
        for (const z of [-0.26, 0.15]) {
          g.gem(gem, x, 0.16, z, 0.22, 0.23);
          g.bar(metal, x, -0.18, z, 0.09, 0.58, 0.12);
          g.bar(metal, x + s * 0.09, -0.43, z, 0.22, 0.09, 0.12);
        }
        break;
      case 'nautilus':
        for (let i: number = 0; i < 10; i++) {
          const a: number = i * 0.57;
          g.gem(i % 2 === 1 ? gem : metal, s * (0.56 + 0.36 * Math.cos(a)), 0.36 * Math.sin(a), -0.36 + i * 0.065, 0.115, 0.18, a);
        }
        break;
      case 'scales':
        g.bar(metal, x, 0, 0, 0.055, 0.68, 0.055);
        g.socket(metal, x, -0.34, 0, 0.32, 0.14, 0.14);
        g.gem(gem, x, -0.22, 0, 0.17, 0.18);
        break;
      case 'mirror':
        for (let i: number = 0; i < 3; i++) g.gem(i === 1 ? gem : metal, s * (0.58 + i * 0.19), 0.06 - i * 0.11, -0.25, 0.18, 0.78 - i * 0.14, s * -0.22);
        break;
    }
  }
  const mantle: Inlay = g.finish();
  mantle.material.emissive.set(gem);
  return mantle;
}
