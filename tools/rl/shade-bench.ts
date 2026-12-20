import { echoNetFits } from '../../sim/rl/echo-contract.ts';
import { readFileSync, writeFileSync } from 'node:fs';
import { loadContent } from '../../sim/content/content.ts';
import type { ShadeNet } from '../../sim/rl/shade-net.ts';
import { readShadeNet, shadeNetFits } from '../../sim/rl/shade-net.ts';
import type { ShadeVerdict } from './shade-verdict.ts';
import { shadeVerdict } from './shade-verdict.ts';
import { benchShades } from './shade-session.ts';

const BENCH = {
  firstSeed: 900000,
  episodes: 400,
} as const;

function flag(name: string, fallback: string): string {
  const at: number = process.argv.indexOf(name);
  return at < 0 ? fallback : (process.argv[at + 1] ?? fallback);
}

const modelPath: string = flag('--model', '');
if (modelPath === '') throw new Error('shade-bench needs --model <file>');
const net: ShadeNet = readShadeNet(new Uint8Array(readFileSync(modelPath)));
if (!echoNetFits(net) && !shadeNetFits(net)) throw new Error(`${modelPath} was trained for another shade contract`);
const first: number = Number(flag('--seed', String(BENCH.firstSeed)));
const count: number = Number(flag('--episodes', String(BENCH.episodes)));
const seeds: number[] = Array.from({ length: count }, (_unused: unknown, index: number): number => first + index);
const content = loadContent();
const verdict: ShadeVerdict = shadeVerdict(benchShades(content, seeds, null), benchShades(content, seeds, net));
const out: string = flag('--out', '');
if (out !== '') writeFileSync(out, `${JSON.stringify(verdict, null, 1)}\n`);
process.stdout.write(`${JSON.stringify(verdict)}\n`);
