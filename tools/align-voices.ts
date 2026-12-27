import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';
import { each, fields, text } from '../sim/content/read.ts';
import { LOUDNESS, VOICE_LEVEL } from '../src/audio/loudness.ts';
import { alignMouth, transcript } from './voice-cues.ts';

const SESSION = { concurrency: 4, rate: 16000, scale: 32768, ms: 1000, versionLength: 10, script: 'data/lines.json', output: 'data/voice-cues.json' } as const;
const WORDS = [
  "bag's B AE G Z",
  "count's K AW N T S",
  "pack's P AE K S",
  'reckoner R EH K AH N ER',
  'satchel S AE CH AH L',
  "supper's S AH P ER Z",
  'timekeepers T AY M K IY P ER Z',
  'unplundered AH N P L AH N D ER D',
];
const run = promisify(execFile);

interface Line {
  readonly id: string;
  readonly script: string;
  readonly path: string;
}

interface Take {
  readonly version: string;
  readonly ms: number;
  readonly lead: number;
  readonly cues: string;
}

function linesOf(file: string): Line[] {
  const manifest = fields(JSON.parse(readFileSync(file, 'utf8')), 'manifest');
  const records = fields(manifest['voice'], 'voice');
  return each(JSON.parse(readFileSync(SESSION.script, 'utf8')), 'script', (raw: unknown, where: string): Line => {
    const source = fields(raw, where);
    const id = text(source, 'id', where);
    const relative = text(records, id, 'voice');
    if (!/^voice\/[a-z0-9_-]+\/[a-z0-9_-]+\.mp3$/u.test(relative) || !/^[a-z0-9_-]+$/u.test(id)) throw new Error(`Bad recording path for ${id}`);
    return { id, script: transcript(text(source, 'text', where)), path: join(dirname(file), relative) };
  });
}

function measure(recording: Buffer): Pick<Take, 'ms' | 'lead'> {
  const limit = SESSION.scale * 10 ** (LOUDNESS.leadFloorDb / 20);
  const bytes = Int16Array.BYTES_PER_ELEMENT;
  const samples = recording.length / bytes;
  let start = 0;
  while (start < samples && Math.abs(recording.readInt16LE(start * bytes)) < limit) start += 1;
  if (start >= samples) throw new Error('Silent recording');
  return { ms: Math.round(samples * SESSION.ms / SESSION.rate), lead: Math.max(0, Math.round((start / SESSION.rate - VOICE_LEVEL.preRollSeconds) * SESSION.ms)) };
}

async function takeOf(line: Line, folder: string, dictionary: string): Promise<Take> {
  const raw = join(folder, line.id + '.raw');
  await run('ffmpeg', ['-v', 'error', '-nostdin', '-i', line.path, '-ar', String(SESSION.rate), '-ac', '1', '-f', 's16le', raw]);
  const span = measure(readFileSync(raw));
  const { stdout } = await run('pocketsphinx', ['-samprate', String(SESSION.rate), '-dict', dictionary, '-phone_align', 'yes', 'align', raw, line.script]);
  const cues = alignMouth(JSON.parse(stdout), line.script);
  const version = createHash('sha256').update(readFileSync(line.path)).digest('hex').slice(0, SESSION.versionLength);
  return { version, ...span, cues };
}

async function bake(manifest: string, base: string): Promise<void> {
  const lines = linesOf(manifest);
  const takes = new Map<string, Take>();
  const folder = mkdtempSync(join(tmpdir(), 'visemes-'));
  try {
    const dictionary = join(folder, 'voice.dict');
    writeFileSync(dictionary, [readFileSync(base, 'utf8').trimEnd(), ...WORDS, ''].join('\n'));
    const pending = lines.values();
    const failures: string[] = [];
    const work = async (): Promise<void> => {
      const next = pending.next();
      if (next.done === true) return;
      const line = next.value;
      try {
        takes.set(line.id, await takeOf(line, folder, dictionary));
      } catch (error) {
        failures.push(line.id);
        const detail = error instanceof Error ? error.message.split('\n').at(0) : 'failed';
        console.error(line.id, detail?.startsWith('Command failed') === true ? 'Check ffmpeg, PocketSphinx and the dictionary' : detail);
      }
      return work();
    };
    await Promise.all(Array.from({ length: SESSION.concurrency }, work));
    if (failures.length > 0 || takes.size !== lines.length) throw new Error(`Aligned ${takes.size} of ${lines.length} lines`);
    const rows = lines.map((line: Line): string => `  ${JSON.stringify(line.id)}: ${JSON.stringify(takes.get(line.id))}`);
    writeFileSync(SESSION.output, '{\n' + rows.join(',\n') + '\n}\n');
    console.log(`Aligned ${takes.size} recordings into ${SESSION.output}`);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

const [, , manifest, dictionary] = process.argv;
if (manifest === undefined || dictionary === undefined) throw new Error('Use node tools/align-voices.ts <manifest.json> <cmudict-en-us.dict>');
await bake(manifest, dictionary);
