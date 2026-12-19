import { key } from './text/translate.ts';

export type EchoCue = 'attack' | 'guard' | 'return' | 'turn' | 'secret';

export interface EchoMember {
  readonly id: string;
  readonly name: string;
  readonly instinct: EchoCue;
  readonly words: Readonly<Record<EchoCue, string>>;
}

const SECRET: string = key('Which one of us summoned you?');

export const COMPANY_CAST: readonly EchoMember[] = [
  { id: 'ash', instinct: 'guard', name: key('Ash'), words: { attack: key('I’ll take this one.'), guard: key('Behind me. Breathe.'), return: key('Still with you.'), turn: key('I see the one on you.'), secret: SECRET } },
  { id: 'pip', instinct: 'return', name: key('Pip'), words: { attack: key('Race you to the next one.'), guard: key('Hey. Stay with us.'), return: key('You could warn us first.'), turn: key('Hands off my friend.'), secret: SECRET } },
  { id: 'vesper', instinct: 'turn', name: key('Vesper'), words: { attack: key('I remember this fight.'), guard: key('We lose you, we all go.'), return: key('For a breath, I lost you.'), turn: key('I know that shadow.'), secret: SECRET } },
  { id: 'rook', instinct: 'attack', name: key('Rook'), words: { attack: key('Leave the flank to me.'), guard: key('Drink. I’ll buy you time.'), return: key('On your flank again.'), turn: key('Switching. Cover me.'), secret: SECRET } },
];

export function echoClip(member: EchoMember, cue: EchoCue): string {
  return `${member.id}-${cue}`;
}
