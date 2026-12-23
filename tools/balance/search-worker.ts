import { parentPort } from 'node:worker_threads';
import type { MessagePort } from 'node:worker_threads';
import { loadContent } from '../../sim/content/content.ts';
import type { Content } from '../../sim/content/types.ts';
import { playFight } from './evolve.ts';
import { readFightMessage } from './search-job.ts';
import type { FightMessage, FoughtMessage } from './search-job.ts';

function serve(port: MessagePort): void {
  const content: Content = loadContent();
  port.on('message', (value: unknown): void => {
    const message: FightMessage = readFightMessage(value);
    const fought: FoughtMessage = { index: message.index, fight: playFight(content, message.job) };
    port.postMessage(fought);
  });
}

if (parentPort !== null) serve(parentPort);
