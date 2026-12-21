import { PARTY_LIMITS } from '../../../src/party/party-protocol.ts';
import { LOCALE_IDS } from '../../../src/locale/locales.ts';
import type { ChartPath } from '../../../sim/content/chart-types.ts';
import type { RarityDef } from '../../../sim/content/types.ts';
import type { Question } from '../../site/answers.ts';
import type { GuideData } from '../data.ts';
import { playerSkills } from '../data.ts';
import { bullets, esc, kbd, link, list, note, para, percent, section, subsection, table } from '../html.ts';
import type { PageBody } from '../layout.ts';

export interface AnswerPage {
  readonly key: string;
  readonly href: string;
  readonly label: string;
  readonly line: string;
  readonly render: (data: GuideData) => PageBody;
}

const PLAY: string = '<p><a class="guide-cta" href="/play/">Play free now</a></p>';

function ask(question: string, answer: string): Question {
  return { question, answer };
}

function questions(entries: readonly Question[]): string {
  return section('questions', 'Questions', `<div class="answer-questions">${entries.map((entry: Question): string => `<div>${subsection(entry.question, para(esc(entry.answer)))}</div>`).join('\n')}</div>`);
}

function layout(left: readonly string[], right: readonly string[], entries: readonly Question[]): string {
  return `<div class="answer">\n<div>${left.join('\n')}</div>\n<div>${right.join('\n')}</div>\n${questions(entries)}\n</div>`;
}

function places(data: GuideData): string {
  return data.content.skillTree.length.toLocaleString('en-US');
}

function topLevel(data: GuideData): string {
  return String(data.content.player.xp.maxLevel);
}

function descentLevel(data: GuideData): string {
  return String(data.content.runTable.minLevel);
}

function acts(data: GuideData): string {
  return String(data.content.world.acts.length);
}

function pathNames(data: GuideData): string {
  return list(data.content.chart.paths.map((path: ChartPath): string => esc(path.name)));
}

function rarityNames(data: GuideData): string {
  return list(data.content.rarities.map((rarity: RarityDef): string => esc(rarity.name)));
}

function freePage(data: GuideData): PageBody {
  const entries: readonly Question[] = [
    ask('Is it really free, or is it a trial?', `It is the whole game: all ${acts(data)} acts, every skill and every level up to ${topLevel(data)}. Nothing is locked behind a payment. The only things for sale are optional supporter packs, and they are cosmetic.`),
    ask('Do I need an account?', 'No. Open the game, pick a hero and play. Signing in with Google or an email address is optional. With the game connected to its server, as it is on theloststorm.com, it lets you carry the same hero to another browser or device.'),
    ask('Do I have to install anything?', 'No. There is no launcher, plugin or extension. The game draws in 3D with WebGL 2, which current versions of Chrome, Edge, Firefox and Safari have built in.'),
    ask('Where is my progress kept?', 'In the browser you play in, saved as you go. Clearing that browser\'s site data removes it, so sign in if you plan to play for a while.'),
  ];
  return {
    kicker: 'Free · In the browser · No download',
    title: 'A free action RPG in your browser',
    lede: 'The Lost Storm is a 3D action RPG that runs in a browser tab. It is free, there is nothing to download, and you do not need an account to start.',
    description: `A free 3D action RPG in your browser: no download, no account. ${acts(data)} voiced acts, random loot and a ${places(data)}-place Skill Tree in one tab.`,
    answers: entries,
    body: layout(
      [
        section(
          'start',
          'How to start',
          [
            bullets([
              `Open ${link('/play/', 'theloststorm.com/play')} in a current browser, on a computer or a phone.`,
              'Pick a hero. The Wayfarer starts up close with a blade, and the Mage starts at range.',
              `Click to walk and to attack, or use WASD. ${kbd('Space')} rolls out of the way of a heavy blow.`,
              'Close the tab when you have had enough. You come back where you left off.',
            ]),
            PLAY,
          ].join('\n'),
        ),
        section(
          'limits',
          'What to know first',
          bullets([
            'It is an open beta. It changes often, and balance is still moving.',
            'It needs a connection to load. It is a 3D game, so an old laptop without a working graphics driver may struggle.',
            'You play with mouse and keyboard or touch.',
          ]),
        ),
      ],
      [
        section(
          'inside',
          'What is in the game',
          table({
            head: ['Part', 'What you get'],
            rows: [
              ['Story', `${acts(data)} voiced acts, about level ${descentLevel(data)} by the end`],
              ['After the story', `The Descent, a run of generated dungeons from level ${descentLevel(data)} to ${topLevel(data)}`],
              ['Skills', `${playerSkills(data).length} skills you can use, changed by the ${link('/guide/tree/', 'Skill Tree')}`],
              ['Skill Tree', `${places(data)} places on ${data.content.chart.paths.length} paths`],
              ['Loot', `${rarityNames(data)} gear with random properties`],
              ['Languages', `${LOCALE_IDS.length} languages`],
            ],
          }),
        ),
      ],
      entries,
    ),
  };
}

function diabloPage(data: GuideData): PageBody {
  const entries: readonly Question[] = [
    ask('Is there a game like Diablo I can play in a browser?', 'Yes. The Lost Storm is a free isometric action RPG in the same genre. You click through packs of monsters, pick up random loot and level a hero, and all of it runs in a browser tab.'),
    ask('Is there something like Path of Exile without the download?', `The Lost Storm has a passive Skill Tree in that spirit, with ${places(data)} places on ${data.content.chart.paths.length} paths. Some places change how a skill works instead of adding a number. It opens in the browser, with no client to install.`),
    ask('Can I play it at work or school, or on a borrowed computer?', 'It needs no install and no admin rights, only a current browser and a network that allows the site. Sign in at theloststorm.com if you want your hero to follow you to the next computer.'),
    ask('Is it made by the people behind those games?', 'No. The Lost Storm is an independent open-source game with its own world, story and characters. It shares the genre, not the setting.'),
  ];
  return {
    kicker: 'Isometric · Loot · Skill Tree',
    title: 'A game like Diablo, in a browser tab',
    lede: 'If you like clearing packs, reading item stats and planning a build, this is that kind of game. It is free and it opens in a tab.',
    description: 'A free game like Diablo or Path of Exile in the browser: isometric combat, random loot, a large passive Skill Tree and nothing to download.',
    answers: entries,
    body: layout(
      [
        section(
          'same',
          'What will feel familiar',
          bullets([
            '<b>The view and the controls.</b> You look down at your hero from an angle, click to move and click to attack.',
            `<b>The loot.</b> Monsters drop ${rarityNames(data)} gear with random properties. ${link('/guide/items/', 'Every property and its range')} is in the guide.`,
            `<b>The build.</b> Each level gives you ${data.content.chart.pointsPerLevel} points for a Skill Tree with ${places(data)} places. The ${data.content.chart.paths.length} paths are ${pathNames(data)}.`,
            `<b>The climb after the story.</b> From level ${descentLevel(data)} the Descent opens: generated dungeons that get deeper and harder the better you do.`,
          ]),
        ),
        section(
          'builds',
          'Where to start with a build',
          para(`The guide has ${link('/guide/builds/', `${data.spec.builds.length} measured builds`)}, each with a route through the Skill Tree. You can also ${link('/heroes/', 'plan a tree')} before you make a hero.`),
        ),
      ],
      [
        section(
          'compare',
          'Next to an action RPG you install',
          [
            table({
                head: ['', 'The Lost Storm', 'One you install'],
              rows: [
                ['To start', 'Open a page', 'Download a client and usually make an account'],
                ['Price', 'Free, with cosmetic supporter packs', 'Varies by game'],
                ['Where it runs', 'Computer or phone, in the browser', 'The systems it was built for'],
                ['Bringing a friend', 'Send a link', 'They install it too'],
                ['Amount of content', `${acts(data)} acts and the Descent`, 'Often far more, built over years'],
                ['The code', 'Open source, MIT licence', 'Usually closed'],
              ],
            }),
            para('A big studio game usually has more classes, more zones and a larger economy. Pick one of those if you want a game to live in for years. Pick this one if you want to be fighting soon, on whatever computer is in front of you.'),
            PLAY,
          ].join('\n'),
        ),
      ],
      entries,
    ),
  };
}

function friendsPage(data: GuideData): PageBody {
  const party = data.content.world.party;
  const size: number = PARTY_LIMITS.size;
  const entries: readonly Question[] = [
    ask('Does my friend need to download anything?', 'No. On theloststorm.com, where the game is connected to its server, they open your link in a browser, pick a hero and play. Neither of you needs an account.'),
    ask('How many people can play together?', `Up to ${size} in one party, while the game is connected to its server. You can also meet other players by the fire in the Hideout and join an open party from the party list.`),
    ask('Do we fight over loot?', 'No. Everyone near a kill gets their own drops and their own gold, and nobody else can pick yours up.'),
    ask('Can I play on a computer while my friend is on a phone?', 'Yes, as long as you are both connected to the game\'s server. It is the same game on both.'),
  ];
  return {
    kicker: `Up to ${size} players · One link`,
    title: 'Play an action RPG with friends in the browser',
    lede: 'Send a friend a link and fight side by side a few minutes later. Nobody installs anything.',
    description: `A free co-op action RPG in the browser. Invite friends with one link and play with up to ${size} players on computers and phones, no download.`,
    answers: entries,
    body: layout(
      [
        section(
          'invite',
          'How to invite a friend',
          [
            bullets([
              `Press ${kbd('Esc')} in the game and choose <b>Invite a friend</b>. That copies your link.`,
              'Send it. Your friend opens it, picks a hero and enters the game.',
              'You get a party invite from them. Choose <b>Join</b>.',
              'Use <b>Teleport</b> in the party panel to go straight to each other.',
            ]),
            note('Parties need the game connected to its server, as it is on theloststorm.com. Stay in the game while your friend loads in: the invite finds you by your hero\'s name, and only while you are online.'),
            PLAY,
          ].join('\n'),
        ),
        section('alone', 'Playing alone', para(`The whole story can be played solo. Later on, Echoes can fight beside you, wearing gear you give them. ${link('/guide/start/', 'Getting started')} covers the first ten minutes.`)),
      ],
      [
        section(
          'changes',
          'What changes in a party',
          table({
            head: ['In a party', 'What happens'],
            rows: [
              ['Loot and gold', 'Everyone near the kill gets their own'],
              ['Experience', `${percent(party.xpPerMember)} more for each extra member near the kill`],
              ['Monsters', `${percent(party.lifePerMember)} more life for each extra member`],
              ['Quests and map', 'Each hero keeps their own'],
              ['Talking', `Party chat, and voice while you hold ${kbd('B')}`],
            ],
          }),
        ),
      ],
      entries,
    ),
  };
}

function phonePage(data: GuideData): PageBody {
  const entries: readonly Question[] = [
    ask('Is there an app to install?', 'No. The game runs in the phone\'s browser. Open the page, turn the phone sideways and play.'),
    ask('Is the phone version cut down?', 'No. It has the same story, skills, loot and Skill Tree. Shadows, rain and textures are lighter so that it runs well.'),
    ask('Can I use the same hero on my computer?', 'Yes. Sign in with Google or an email address on both while the game is connected to its server, as it is on theloststorm.com. Without signing in or without the server, a hero stays in the browser where you made it.'),
    ask('What does the phone need?', 'A current version of Chrome, Safari, Edge or Firefox with WebGL 2. Newer phones run it more smoothly than old ones.'),
  ];
  return {
    kicker: 'Touch · No app',
    title: 'An action RPG in your phone\'s browser',
    lede: 'The full game, played with touch, with no app store in between.',
    description: `A free 3D action RPG in your phone's browser, with touch controls and no app to install. The same ${acts(data)} acts, loot and Skill Tree as on a computer.`,
    answers: entries,
    body: layout(
      [
        section(
          'controls',
          'How it plays with touch',
          [
            table({
                head: ['To do this', 'Do this'],
              rows: [
                ['Walk', 'Drag on the left of the screen, or tap the ground'],
                ['Attack', 'Tap an enemy'],
                ['Use a skill', 'Tap its button. It aims at the nearest enemy in front of you'],
                ['Drink a flask', 'Tap the flask. It shows how many drinks are left'],
                ['Zoom', 'Pinch'],
                ['Open the bag, tree or map', 'Tap the buttons along the top'],
              ],
            }),
            PLAY,
          ].join('\n'),
        ),
      ],
      [
        section(
          'better',
          'Make it run better',
          bullets([
            'Turn the phone sideways. The game is laid out for a wide screen.',
            'Load it on Wi-Fi the first time. The browser keeps most of it for later visits.',
            'Close other heavy tabs, and turn off battery saver if the picture stutters.',
          ]),
        ),
        section(
          'both',
          'Phone and computer together',
          bullets([
            'Sign in on both while the game is connected to its server, and one hero follows you: fight on the train, spend your points at your desk.',
            `A friend on a computer can join your party. ${link('/guide/play-with-friends/', 'How to invite them')}.`,
            `The Skill Tree is easier to read on a wide screen. ${link('/heroes/', 'Plan it there')} and share the route.`,
          ]),
        ),
      ],
      entries,
    ),
  };
}

export const ANSWER_PAGES: readonly AnswerPage[] = [
  { key: 'free-browser-action-rpg', href: '/guide/free-browser-action-rpg/', label: 'A free action RPG in your browser', line: 'What is free, what you need, how to start and what is in the game.', render: freePage },
  { key: 'games-like-diablo', href: '/guide/games-like-diablo/', label: 'A game like Diablo, in a browser tab', line: 'What it shares with the genre, and how it compares with a game you install.', render: diabloPage },
  { key: 'play-with-friends', href: '/guide/play-with-friends/', label: 'Play with friends', line: 'How the invite link works, and what changes in a party.', render: friendsPage },
  { key: 'play-on-phone', href: '/guide/play-on-phone/', label: 'Play on a phone', line: 'Touch controls, what the phone needs and how to make it run better.', render: phonePage },
];
