import links from '../../data/links.json' with { type: 'json' };
import skillTree from '../../data/skill-tree.json' with { type: 'json' };
import type { Links } from '../../src/launch/links.ts';
import { readLinks } from '../../src/launch/links.ts';
import type { GuidePage } from '../guide/site.ts';
import { GUIDE_PAGES } from '../guide/site.ts';
import type { Answer } from './answers.ts';
import { answersFor } from './answers.ts';
import { absolute, SITE } from './head.ts';
import { CHANGELOG_PATH } from '../changelog/page.ts';
import { FORUMS_PATH, HEROES_PATH, STORY_PATH, SUPPORT_PATH } from './crawl.ts';

export const LLMS_PATH: string = '/llms.txt';

const LLMS_LINKS: Links = readLinks(links);
const SKILL_TREE_PLACES: string = skillTree.length.toLocaleString('en-US');

function facts(hasServer: boolean): readonly string[] {
  return [
    'Free to play in the browser: no download, no account required.',
    'Plays on desktop (click to move and attack) and on phones (touch).',
    hasServer ? 'Solo or live co-op: invite a friend with one link; other players meet in the Hideout.' : 'Single player.',
    `Four voiced acts, heroes up to level 80, a ${SKILL_TREE_PLACES}-place passive Skill Tree across five paths, gear with random affixes.`,
    hasServer ? 'Progress saves automatically in the browser, with optional Google or email cloud sync.' : 'Progress saves automatically in the browser.',
    'Open source under the MIT licence, listed on Open Web Arcade, built by Mergestorm.',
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
    '## Play & Community',
    '',
    `- [Play ${SITE.name}](${absolute(SITE.playPath)}): the game itself, in the browser`,
    `- [Home page](${absolute('/')}): what the game is, with clips, live ladder, and open-source metrics`,
    `- [The Story](${absolute(STORY_PATH)}): the world, moments, Timekeepers, and four playable acts (spoilers stay folded)`,
    `- [Heroes & Skill Tree](${absolute(HEROES_PATH)}): inspect characters, equipped gear, and plan routes on the ${SKILL_TREE_PLACES}-place Skill Tree`,
    `- [Community Forums](${absolute(FORUMS_PATH)}): General discussion, Builds & Guides, Feedback & Ideas, and Bug Reports`,
    `- [Supporter Packs](${absolute(SUPPORT_PATH)}): optional cosmetic supporter packs (Wayfarer, Stormkeeper, Warden Patron) powered by Mergestorm via Stripe, zero pay-to-win`,
    `- [Changelog](${absolute(CHANGELOG_PATH)}): every major update, newest first`,
    '',
    "## Player's guide",
    '',
    ...guide,
    '',
    '## Source & Ecosystem',
    '',
    `- [Code on GitHub](${LLMS_LINKS.github}): MIT licence`,
    `- [Asset credits](${LLMS_LINKS.github}/blob/main/ASSETS.md): where every model, animation and texture comes from`,
    '- [Open Web Arcade](https://openwebarcade.com/games/the-lost-storm): playable on the open-source web arcade',
    '- [Mergestorm](https://mergestorm.ai): built and shipped by Mergestorm',
    '',
    '## Questions',
    '',
    ...answers,
  ].join('\n');
}
