export interface ReplayCommand {
  readonly type: 'replay';
}

export interface JumpDialogueCommand {
  readonly type: 'dialogue_jump';
  readonly index: number;
}

export interface CloseDialogueCommand {
  readonly type: 'dialogue_close';
}
