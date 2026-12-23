import { parentPort } from 'node:worker_threads';
import type { MessagePort } from 'node:worker_threads';
import { loadContent } from '../../sim/content/content.ts';
import type { Content } from '../../sim/content/types.ts';
import { playFight } from './evolve.ts';
import { readFightJob } from './search-job.ts';

function serve(port: MessagePort): void {
  const content: Content = loadContent();
  port.on('message', (value: unknown): void => port.postMessage(playFight(content, readFightJob(value))));
}

if (parentPort !== null) serve(parentPort);
