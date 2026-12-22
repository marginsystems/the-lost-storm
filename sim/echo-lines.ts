import { key } from './text/translate.ts';

export type EchoCue = 'attack' | 'guard' | 'return' | 'turn' | 'secret' | 'close' | 'far' | 'rematch';

export interface EchoMember {
  readonly id: string;
  readonly name: string;
  readonly instinct: EchoCue;
  readonly words: Readonly<Record<EchoCue, string>>;
}

const SECRET: string = key('Which one of us summoned you?');

export const COMPANY_CAST: readonly EchoMember[] = [
  { id: 'ash', instinct: 'guard', name: key('Ash'), words: { attack: key('I’ll take this one.'), guard: key('Behind me. Breathe.'), return: key('Still with you.'), turn: key('I see the one on you.'), close: key('You like it close. I’ve got your back.'), far: key('You keep your distance. I’ll hold the line.'), rematch: key('Last time, we lost you here.'), secret: SECRET } },
  { id: 'pip', instinct: 'return', name: key('Pip'), words: { attack: key('Race you to the next one.'), guard: key('Hey. Stay with us.'), return: key('You could warn us first.'), turn: key('Hands off my friend.'), close: key('Always first in, aren’t you?'), far: key('You’re getting good at keeping away.'), rematch: key('Round two. We’ve got this.'), secret: SECRET } },
  { id: 'vesper', instinct: 'turn', name: key('Vesper'), words: { attack: key('I remember this fight.'), guard: key('We lose you, we all go.'), return: key('For a breath, I lost you.'), turn: key('I know that shadow.'), close: key('You fight closer now. I hear your heartbeat.'), far: key('You’ve learned to strike from afar.'), rematch: key('I remember when you fell here.'), secret: SECRET } },
  { id: 'rook', instinct: 'attack', name: key('Rook'), words: { attack: key('Leave the flank to me.'), guard: key('Drink. I’ll buy you time.'), return: key('On your flank again.'), turn: key('Switching. Cover me.'), close: key('You close in. I take the flank.'), far: key('You keep them at range. I circle round.'), rematch: key('This time, we cover each other.'), secret: SECRET } },
];

export function echoClip(member: EchoMember, cue: EchoCue): string {
  return `${member.id}-${cue}`;
}
