import links from '../../data/links.json' with { type: 'json' };
import type { Links } from '../../src/launch/links.ts';
import { readLinks } from '../../src/launch/links.ts';
import type { GuidePage } from '../guide/site.ts';
import { GUIDE_PAGES } from '../guide/site.ts';
import type { Answer } from './answers.ts';
import { answersFor } from './answers.ts';
import { absolute, SITE } from './head.ts';

export const LLMS_PATH: string = '/llms.txt';

const LLMS_LINKS: Links = readLinks(links);

function facts(hasServer: boolean): readonly string[] {
  return [
    'Free to play in the browser: no download, no account required.',
    'Plays on desktop (click to move and attack) and on phones (touch).',
    hasServer ? 'Solo or live co-op: invite a friend with one link; other players meet in the Hideout.' : 'Single player.',
    'Three voiced acts, heroes up to level 60, a passive Skill Tree with five paths, gear with random affixes.',
    'Progress saves automatically in the browser.',
    'Open source under the MIT licence.',
  ];
}

export function llmsTxt(hasServer: boolean): string {
  const guide: readonly string[] = GUIDE_PAGES.map((page: GuidePage): string => `- [${page.label}](${absolute(page.href)})`);
  const answers: readonly string[] = answersFor(hasServer).flatMap((entry: Answer): readonly string[] => [`### ${entry.question}`, '', entry.answer, '']);
  return [
    `# ${SITE.name}`,
    '',
    `> ${SITE.description}`,
    '',
    ...facts(hasServer).map((line: string): string => `- ${line}`),
    '',
    '## Play',
    '',
    `- [Play ${SITE.name}](${absolute(SITE.playPath)}): the game itself, in the browser`,
    `- [Home page](${absolute('/')}): what the game is, with clips and screenshots`,
    '',
    "## Player's guide",
    '',
    ...guide,
    '',
    '## Source',
    '',
    `- [Code on GitHub](${LLMS_LINKS.github}): MIT licence`,
    `- [Asset credits](${LLMS_LINKS.github}/blob/main/ASSETS.md): where every model, animation and texture comes from`,
    '',
    '## Questions',
    '',
    ...answers,
  ].join('\n');
}
