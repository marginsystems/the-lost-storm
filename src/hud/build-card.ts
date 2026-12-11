import type { Content, SkillTreeNodeDef } from '../../sim/content/types.ts';
import type { ChartBounds } from './chart-model.ts';
import { chartBounds, placeTint } from './chart-model.ts';
import type { BuildSummary, SharedBuild } from './build-share.ts';
import { summarizeBuild } from './build-share.ts';
import { t, tn } from '../../sim/text/translate.ts';

export const BUILD_CARD = {
  width: 1200,
  height: 630,
  padding: 56,
  columnGap: 24,
  frameInset: 22,
  frameRadius: 18,
  frameStroke: 1.5,
  mapLeft: 660,
  mapTop: 64,
  mapWidth: 484,
  mapHeight: 468,
  mapPad: 28,
  mapRadius: 16,
  mapGlowInner: 12,
  mapGlowShare: 0.55,
  auraX: 220,
  auraY: 150,
  auraInner: 20,
  auraOuter: 520,
  linkLitWidth: 2.2,
  linkDimWidth: 0.8,
  keystoneRadius: 5.5,
  notableRadius: 4.2,
  minorRadius: 2.3,
  unlitRadiusScale: 0.65,
  unlitRadiusFloor: 1.4,
  kickerY: 86,
  nameY: 144,
  subtitleY: 182,
  statTop: 212,
  statWidth: 170,
  statHeight: 74,
  statStride: 186,
  statRadius: 10,
  statInsetX: 16,
  statLabelOffsetY: 24,
  statValueOffsetY: 56,
  weaponY: 326,
  weaponStep: 32,
  skillsLimit: 6,
  skillsLabelStep: 16,
  pillPadX: 26,
  pillTextOffsetX: 13,
  pillTextOffsetY: 21,
  pillHeight: 32,
  pillRadius: 8,
  pillGapX: 10,
  pillRowStep: 40,
  skillsAfterStep: 58,
  notablesLimit: 4,
  notablesLabelStep: 24,
  footerOffsetBottom: 46,
  bgDark: '#05070b',
  bgMid: '#0d1522',
  mapBg: 'rgba(7, 11, 18, 0.72)',
  mapBorder: 'rgba(170, 194, 224, 0.16)',
  border: 'rgba(220, 196, 148, 0.34)',
  gold: '#e8c47a',
  text: '#eef3fa',
  dim: '#98a6bc',
  pillBg: 'rgba(255, 255, 255, 0.07)',
  pillBorder: 'rgba(255, 255, 255, 0.16)',
  unlitNode: 'rgba(165, 184, 212, 0.16)',
  unlitLink: 'rgba(165, 184, 212, 0.07)',
  fontKicker: '700 16px Georgia, serif',
  fontName: '700 42px Georgia, serif',
  fontSubtitle: '600 20px system-ui, sans-serif',
  fontStatLabel: '600 12px system-ui, sans-serif',
  fontStatValue: '700 24px system-ui, sans-serif',
  fontSection: '700 13px system-ui, sans-serif',
  fontWeapon: '600 13px system-ui, sans-serif',
  fontPill: '600 15px system-ui, sans-serif',
  fontNotables: '500 15px system-ui, sans-serif',
  fontFooter: '600 15px system-ui, sans-serif',
} as const;

export interface BuildCardStats {
  readonly life: number;
  readonly dps: number;
  readonly armour: number;
  readonly weaponName: string | null;
}

function drawRoundedRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawTreeConstellation(ctx: CanvasRenderingContext2D, content: Content, build: SharedBuild, summary: BuildSummary): void {
  const nodes: readonly SkillTreeNodeDef[] = content.skillTree;
  const bounds: ChartBounds = chartBounds(nodes);
  const spanX: number = Math.max(1, bounds.right - bounds.left);
  const spanY: number = Math.max(1, bounds.bottom - bounds.top);
  const scale: number = Math.min((BUILD_CARD.mapWidth - BUILD_CARD.mapPad * 2) / spanX, (BUILD_CARD.mapHeight - BUILD_CARD.mapPad * 2) / spanY);
  const offsetX: number = BUILD_CARD.mapLeft + (BUILD_CARD.mapWidth - spanX * scale) / 2;
  const offsetY: number = BUILD_CARD.mapTop + (BUILD_CARD.mapHeight - spanY * scale) / 2;
  const at = (node: SkillTreeNodeDef): readonly [number, number] => [offsetX + (node.column - bounds.left) * scale, offsetY + (node.row - bounds.top) * scale];
  const byId: ReadonlyMap<string, SkillTreeNodeDef> = new Map<string, SkillTreeNodeDef>(nodes.map((node: SkillTreeNodeDef): [string, SkillTreeNodeDef] => [node.id, node]));
  const taken: ReadonlySet<string> = new Set<string>(build.allocated);

  drawRoundedRect(ctx, BUILD_CARD.mapLeft, BUILD_CARD.mapTop, BUILD_CARD.mapWidth, BUILD_CARD.mapHeight, BUILD_CARD.mapRadius);
  ctx.fillStyle = BUILD_CARD.mapBg;
  ctx.fill();
  ctx.strokeStyle = BUILD_CARD.mapBorder;
  ctx.lineWidth = 1;
  ctx.stroke();

  const centerX: number = BUILD_CARD.mapLeft + BUILD_CARD.mapWidth / 2;
  const centerY: number = BUILD_CARD.mapTop + BUILD_CARD.mapHeight / 2;
  const glow = ctx.createRadialGradient(centerX, centerY, BUILD_CARD.mapGlowInner, centerX, centerY, BUILD_CARD.mapWidth * BUILD_CARD.mapGlowShare);
  glow.addColorStop(0, `${summary.pathTint}28`);
  glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(BUILD_CARD.mapLeft, BUILD_CARD.mapTop, BUILD_CARD.mapWidth, BUILD_CARD.mapHeight);

  for (const node of nodes) {
    const [x1, y1] = at(node);
    for (const prevId of node.requires) {
      const other: SkillTreeNodeDef | undefined = byId.get(prevId);
      if (other === undefined) continue;
      const [x2, y2] = at(other);
      const lit: boolean = taken.has(node.id) && taken.has(other.id);
      ctx.strokeStyle = lit ? summary.pathTint : BUILD_CARD.unlitLink;
      ctx.lineWidth = lit ? BUILD_CARD.linkLitWidth : BUILD_CARD.linkDimWidth;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }
  }

  for (const node of nodes) {
    const [x, y] = at(node);
    const lit: boolean = taken.has(node.id);
    const radius: number = node.kind === 'keystone' ? BUILD_CARD.keystoneRadius : node.kind === 'notable' ? BUILD_CARD.notableRadius : BUILD_CARD.minorRadius;
    ctx.beginPath();
    ctx.arc(x, y, lit ? radius : Math.max(BUILD_CARD.unlitRadiusFloor, radius * BUILD_CARD.unlitRadiusScale), 0, Math.PI * 2);
    ctx.fillStyle = lit ? placeTint(content, node) : BUILD_CARD.unlitNode;
    ctx.fill();
  }
}

export function drawBuildCard(canvas: HTMLCanvasElement, content: Content, build: SharedBuild, stats: BuildCardStats, siteLabel: string): void {
  canvas.width = BUILD_CARD.width;
  canvas.height = BUILD_CARD.height;
  const ctx: CanvasRenderingContext2D | null = canvas.getContext('2d');
  if (ctx === null) return;
  const summary: BuildSummary = summarizeBuild(content, build);
  const leftMaxWidth: number = BUILD_CARD.mapLeft - BUILD_CARD.padding - BUILD_CARD.columnGap;

  const bg = ctx.createLinearGradient(0, 0, BUILD_CARD.width, BUILD_CARD.height);
  bg.addColorStop(0, BUILD_CARD.bgMid);
  bg.addColorStop(1, BUILD_CARD.bgDark);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, BUILD_CARD.width, BUILD_CARD.height);

  const aura = ctx.createRadialGradient(BUILD_CARD.auraX, BUILD_CARD.auraY, BUILD_CARD.auraInner, BUILD_CARD.auraX, BUILD_CARD.auraY, BUILD_CARD.auraOuter);
  aura.addColorStop(0, `${summary.pathTint}2e`);
  aura.addColorStop(1, 'rgba(5, 7, 11, 0)');
  ctx.fillStyle = aura;
  ctx.fillRect(0, 0, BUILD_CARD.width, BUILD_CARD.height);

  drawRoundedRect(ctx, BUILD_CARD.frameInset, BUILD_CARD.frameInset, BUILD_CARD.width - BUILD_CARD.frameInset * 2, BUILD_CARD.height - BUILD_CARD.frameInset * 2, BUILD_CARD.frameRadius);
  ctx.strokeStyle = BUILD_CARD.border;
  ctx.lineWidth = BUILD_CARD.frameStroke;
  ctx.stroke();

  const x: number = BUILD_CARD.padding;
  ctx.fillStyle = BUILD_CARD.gold;
  ctx.font = BUILD_CARD.fontKicker;
  ctx.fillText(t('THE LOST STORM · BUILD CARD'), x, BUILD_CARD.kickerY, leftMaxWidth);

  ctx.fillStyle = BUILD_CARD.text;
  ctx.font = BUILD_CARD.fontName;
  ctx.fillText(build.name ?? t('Wanderer'), x, BUILD_CARD.nameY, leftMaxWidth);

  const subtitle: string = tn('Level {level}  ·  {path}  ·  {count} tree point', 'Level {level}  ·  {path}  ·  {count} tree points', summary.points, {
    level: build.level,
    path: summary.specialtyName ?? summary.pathName ?? t('Wanderer'),
  });
  ctx.fillStyle = summary.pathTint;
  ctx.font = BUILD_CARD.fontSubtitle;
  ctx.fillText(subtitle, x, BUILD_CARD.subtitleY, leftMaxWidth);

  const statItems: readonly (readonly [string, string])[] = [
    [t('LIFE'), String(Math.round(stats.life))],
    [t('DPS'), String(Math.round(stats.dps))],
    [t('ARMOUR'), String(Math.round(stats.armour))],
  ];
  let statX: number = x;
  for (const [labelText, valueText] of statItems) {
    drawRoundedRect(ctx, statX, BUILD_CARD.statTop, BUILD_CARD.statWidth, BUILD_CARD.statHeight, BUILD_CARD.statRadius);
    ctx.fillStyle = BUILD_CARD.pillBg;
    ctx.fill();
    ctx.strokeStyle = BUILD_CARD.pillBorder;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = BUILD_CARD.dim;
    ctx.font = BUILD_CARD.fontStatLabel;
    ctx.fillText(labelText, statX + BUILD_CARD.statInsetX, BUILD_CARD.statTop + BUILD_CARD.statLabelOffsetY);
    ctx.fillStyle = BUILD_CARD.text;
    ctx.font = BUILD_CARD.fontStatValue;
    ctx.fillText(valueText, statX + BUILD_CARD.statInsetX, BUILD_CARD.statTop + BUILD_CARD.statValueOffsetY);
    statX += BUILD_CARD.statStride;
  }

  let cursorY: number = BUILD_CARD.weaponY;
  if (stats.weaponName !== null) {
    ctx.fillStyle = BUILD_CARD.dim;
    ctx.font = BUILD_CARD.fontWeapon;
    ctx.fillText(t('WEAPON · {weapon}', { weapon: stats.weaponName }), x, cursorY, leftMaxWidth);
    cursorY += BUILD_CARD.weaponStep;
  }

  if (summary.skills.length > 0) {
    ctx.fillStyle = BUILD_CARD.gold;
    ctx.font = BUILD_CARD.fontSection;
    ctx.fillText(t('SKILLS'), x, cursorY);
    cursorY += BUILD_CARD.skillsLabelStep;
    let pillX: number = x;
    ctx.font = BUILD_CARD.fontPill;
    for (const skillName of summary.skills.slice(0, BUILD_CARD.skillsLimit)) {
      const width: number = Math.ceil(ctx.measureText(skillName).width) + BUILD_CARD.pillPadX;
      if (pillX + width > BUILD_CARD.mapLeft - BUILD_CARD.columnGap) {
        pillX = x;
        cursorY += BUILD_CARD.pillRowStep;
      }
      drawRoundedRect(ctx, pillX, cursorY, width, BUILD_CARD.pillHeight, BUILD_CARD.pillRadius);
      ctx.fillStyle = BUILD_CARD.pillBg;
      ctx.fill();
      ctx.strokeStyle = `${summary.pathTint}66`;
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = BUILD_CARD.text;
      ctx.fillText(skillName, pillX + BUILD_CARD.pillTextOffsetX, cursorY + BUILD_CARD.pillTextOffsetY);
      pillX += width + BUILD_CARD.pillGapX;
    }
    cursorY += BUILD_CARD.skillsAfterStep;
  }

  if (summary.notables.length > 0) {
    ctx.fillStyle = BUILD_CARD.gold;
    ctx.font = BUILD_CARD.fontSection;
    ctx.fillText(t('KEYSTONES & NOTABLES'), x, cursorY);
    cursorY += BUILD_CARD.notablesLabelStep;
    ctx.fillStyle = BUILD_CARD.dim;
    ctx.font = BUILD_CARD.fontNotables;
    ctx.fillText(summary.notables.slice(0, BUILD_CARD.notablesLimit).join('  ·  '), x, cursorY, leftMaxWidth);
  }

  drawTreeConstellation(ctx, content, build, summary);

  ctx.fillStyle = BUILD_CARD.dim;
  ctx.font = BUILD_CARD.fontFooter;
  ctx.fillText(t('{site}  ·  Free browser ARPG', { site: siteLabel }), x, BUILD_CARD.height - BUILD_CARD.footerOffsetBottom, leftMaxWidth);
}

export function downloadBuildCard(content: Content, build: SharedBuild, stats: BuildCardStats, siteLabel: string): boolean {
  try {
    const canvas: HTMLCanvasElement = document.createElement('canvas');
    drawBuildCard(canvas, content, build, stats, siteLabel);
    const dataUrl: string = canvas.toDataURL('image/png');
    const anchor: HTMLAnchorElement = document.createElement('a');
    const rawSlug: string = (build.name ?? 'hero').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const slug: string = rawSlug === '' ? 'hero' : rawSlug;
    anchor.download = `${slug}-lost-storm-build.png`;
    anchor.href = dataUrl;
    anchor.click();
    return true;
  } catch {
    return false;
  }
}
