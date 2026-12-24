import type { SkillTreeNodeDef } from '../../sim/content/types.ts';
import { sourceText } from '../locale/source-text.ts';

export type SourceOf = (path: string, shown: string) => string;

export function sourcePlaceName(node: SkillTreeNodeDef, source: SourceOf = sourceText): string {
  const path: string = node.common === null ? `skillTree/${node.id}/name` : `chart/common/places/${node.common}/name`;
  return source(path, node.name);
}
