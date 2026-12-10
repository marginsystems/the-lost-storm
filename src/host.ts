export interface HostRules {
  readonly pauseWhenHidden: boolean;
  readonly stillPage: boolean;
  readonly menuKeys: readonly string[];
  readonly quickStart: boolean;
}

export const HOST: HostRules = {
  pauseWhenHidden: false,
  stillPage: false,
  menuKeys: [],
  quickStart: true,
};
