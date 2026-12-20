import { DESCENT_SCENES, type DescentScene, type SceneHost, type ScenePair } from '../content/descent-scenes.ts';

function hosts(host: SceneHost, id: string): boolean {
  return host.zones.includes(id) || host.startsWith.some((start: string): boolean => id.startsWith(start));
}

export function setting(id: string, alternate: boolean): DescentScene {
  const pair: ScenePair = DESCENT_SCENES.hosts.find((host: SceneHost): boolean => hosts(host, id)) ?? DESCENT_SCENES.otherwise;
  return alternate ? pair.alternate : pair.scene;
}
