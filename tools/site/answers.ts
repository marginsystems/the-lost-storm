import { esc } from '../guide/html.ts';
import type { JsonObject } from './head.ts';

export interface Answer {
  readonly question: string;
  readonly answer: string;
  readonly needsServer: boolean;
}

export const FAQ_MARK: string = '<div class="faq-list" data-faq></div>';

export const ANSWERS: readonly Answer[] = [
  {
    question: 'Is there a free Diablo-like game I can play in my browser?',
    answer: 'Yes. The Lost Storm is a free 3D isometric action RPG in the same genre: you cut through packs of monsters, pick up gear with random affixes and level your hero across three voiced acts. It runs in a browser tab at theloststorm.com, with nothing to download and no account to make.',
    needsServer: false,
  },
  {
    question: 'Is there a game like Path of Exile with no download?',
    answer: 'The Lost Storm has a large passive Skill Tree in that spirit: hundreds of nodes on five paths, some of which change how a skill works, such as Cleave turning into a burning Firewheel. It plays in the browser on desktop or phone, so there is no client to install.',
    needsServer: false,
  },
  {
    question: 'Is there a co-op RPG I can play in the browser with a friend?',
    answer: 'Yes. In The Lost Storm you can invite a friend into live co-op with one link, and meet other players by the fire in the Hideout. Co-op is free like the rest of the game.',
    needsServer: true,
  },
  {
    question: 'Is The Lost Storm really free?',
    answer: 'Yes. The whole game is free to play in the browser, with no download and no account required. Your progress saves automatically in your browser.',
    needsServer: false,
  },
  {
    question: 'Can I play it on my phone?',
    answer: 'Yes. On a desktop you click to move and attack; on a phone you play with touch, in the same browser game.',
    needsServer: false,
  },
  {
    question: 'Is The Lost Storm open source?',
    answer: 'Yes. The client is open source under the MIT licence on GitHub (marginsystems/the-lost-storm), listed on Open Web Arcade, and built by Mergestorm. Models, animations and textures come from free libraries listed in the asset credits.',
    needsServer: false,
  },
  {
    question: 'Can I inspect my character and plan Skill Tree builds outside the game?',
    answer: 'Yes. Open the Heroes & Skill Tree page on theloststorm.com/heroes/ to inspect your characters, equipped gear, and lifetime stats, look up any player on the live ladder, or plan and share routes across all 1,283 places on the Skill Tree.',
    needsServer: true,
  },
  {
    question: 'Where can I share builds, leave feedback, or report bugs?',
    answer: 'Visit the Community Forums at theloststorm.com/forums/ to post in General, Builds & Guides, Feedback & Ideas, or Bug Reports using your game account, or join the Discord server.',
    needsServer: true,
  },
];

export function answersFor(hasServer: boolean): readonly Answer[] {
  return ANSWERS.filter((entry: Answer): boolean => hasServer || !entry.needsServer);
}

export function answersHtml(entries: readonly Answer[]): string {
  const items: string = entries
    .map(
      (entry: Answer): string =>
        `<details class="faq-item"><summary class="faq-trigger"><h3>${esc(entry.question)}</h3><span class="faq-icon" aria-hidden="true"></span></summary><div class="faq-body"><p>${esc(entry.answer)}</p></div></details>`,
    )
    .join('');
  return `<div class="faq-list">${items}</div>`;
}

export function faqPage(entries: readonly Answer[], url: string): JsonObject {
  return {
    '@type': 'FAQPage',
    '@id': `${url}#faq`,
    url,
    mainEntity: entries.map((entry: Answer): JsonObject => ({ '@type': 'Question', name: entry.question, acceptedAnswer: { '@type': 'Answer', text: entry.answer } })),
  };
}
