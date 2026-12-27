import { Color } from 'three';
import { markerKind } from '../../sim/content/markers.ts';
import type { Content, PropDef, SurfaceGlow, ZoneDef } from '../../sim/content/types.ts';
import type { ReadonlyVec2 } from '../../sim/math.ts';
import { barrierPieces } from '../../sim/nav/barrier.ts';
import { cliffRocks } from '../../sim/nav/cliff-rocks.ts';
import { CORNER_PILLAR_RADIUS, isFloorCell, tileAtCell, wallCorners, wallEdges, zoneColumns, zoneRows } from '../../sim/nav/layout.ts';
import { tileHeight } from '../../sim/nav/terrain.ts';
import type { BounceBox, BounceColor, BounceGroundGrid, BounceLightSource, BounceScene } from '../three-kit/bounce-light/types.ts';
import { lightPoint } from './prop-lights.ts';
import { fixtureLights } from './street-fixtures.ts';
import { liftAt } from './terrain-lift.ts';

export const ZONE_BOUNCE_SCENE = {
  propPowerScale: 0.24,
  maxPropPower: 24,
  propReachScale: 1.15,
  minPropReach: 6,
  maxPropReach: 30,
  waypointPowerScale: 0.58,
  waypointReachScale: 1.75,
  waypointMinReach: 10,
  waypointMaxReach: 18,
  glowMinProduct: 0.04,
  glowPowerScale: 11.0,
  glowReachBase: 18,
  glowReachAreaScale: 0.65,
  glowMaxReach: 28,
  glowLift: 0.65,
  glowFrontBias: 0.52,
  glowBackCutoff: -0.15,
  glowMaxPatchCells: 4,
  glowMaxElevationStep: 0.75,
  fallPowerScale: 22.0,
  fallProbe: 1.2,
  fallOutset: 0.85,
  fallFrontBias: 0.48,
  fallReach: 28,
  fallSamples: 4,
  fallLift: 0.45,
  minBlockerHeight: 1.2,
  minBlockRadius: 0.45,
  defaultTallWallHeight: 4.0,
  defaultLowWallHeight: 1.4,
  cliffMinRise: 1.0,
  cliffTopPad: 1.4,
  maxMemoryBytes: 4 * 1024 * 1024,
  compactMaxArea: 10000,
  compactPageMetres: 10,
  pageMetres: 20,
  innerCells: 10,
  dirInnerCells: 5,
  heights: [0.5, 2.0, 4.5, 8.0] as readonly [number, number, number, number],
  topFade: [11, 16] as readonly [number, number],
} as const;

const DEGREES: number = Math.PI / 180;
const CARDINALS: readonly (readonly [number, number])[] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

interface GlowCell {
  readonly key: string;
  readonly color: BounceColor;
  readonly product: number;
  readonly lift: number;
}

function linearColor(hex: string): BounceColor {
  const color: Color = new Color(hex);
  return [color.r, color.g, color.b];
}

function glowForTile(content: Content, zone: ZoneDef, tile: string): { readonly key: string; readonly glow: SurfaceGlow; readonly product: number } | null {
  const surfaceId: string | undefined = zone.floors[tile];
  if (surfaceId === undefined) return null;
  let bestKey: string | null = null;
  let bestGlow: SurfaceGlow | null = null;
  let bestProduct: number = 0;

  const baseGlow: SurfaceGlow | null = content.surfaces.get(surfaceId)?.glow ?? null;
  if (baseGlow !== null) {
    const product: number = baseGlow.strength * baseGlow.cover;
    if (product > bestProduct) {
      bestKey = surfaceId;
      bestGlow = baseGlow;
      bestProduct = product;
    }
  }

  for (const blend of zone.terrain?.blends ?? []) {
    if (blend.near !== tile) continue;
    const blendGlow: SurfaceGlow | null = content.surfaces.get(blend.surface)?.glow ?? null;
    if (blendGlow === null) continue;
    const product: number = blendGlow.strength * blendGlow.cover * blend.cover;
    if (product > bestProduct) {
      bestKey = `${blend.surface}:${tile}`;
      bestGlow = blendGlow;
      bestProduct = product;
    }
  }

  if (bestKey === null || bestGlow === null || bestProduct < ZONE_BOUNCE_SCENE.glowMinProduct) return null;
  return { key: bestKey, glow: bestGlow, product: bestProduct };
}

function pushRotatedFootprintBoxes(
  def: PropDef,
  x: number,
  baseY: number,
  z: number,
  rotationDegrees: number,
  scale: number,
  out: BounceBox[],
): void {
  const height: number = def.height * scale;
  if (height < ZONE_BOUNCE_SCENE.minBlockerHeight) return;
  let addedFromOutlines: boolean = false;
  if (def.footprints.length > 0) {
    const angle: number = rotationDegrees * DEGREES;
    const cos: number = Math.cos(angle);
    const sin: number = Math.sin(angle);
    for (const outline of def.footprints) {
      if (outline.length < 3) continue;
      let minX: number = Infinity;
      let maxX: number = -Infinity;
      let minZ: number = Infinity;
      let maxZ: number = -Infinity;
      for (const point of outline) {
        const px: number = (point.x * cos + point.z * sin) * scale + x;
        const pz: number = (-point.x * sin + point.z * cos) * scale + z;
        if (px < minX) minX = px;
        if (px > maxX) maxX = px;
        if (pz < minZ) minZ = pz;
        if (pz > maxZ) maxZ = pz;
      }
      if (maxX > minX && maxZ > minZ) {
        out.push({ minX, maxX, minY: baseY, maxY: baseY + height, minZ, maxZ });
        addedFromOutlines = true;
      }
    }
  }
  if (addedFromOutlines) return;
  const radius: number = def.blockRadius * scale;
  if (radius < ZONE_BOUNCE_SCENE.minBlockRadius) return;
  out.push({ minX: x - radius, maxX: x + radius, minY: baseY, maxY: baseY + height, minZ: z - radius, maxZ: z + radius });
}

function addFixtureCores(def: PropDef, x: number, y: number, z: number, yaw: number, blockers: BounceBox[]): void {
  const cos: number = Math.cos(yaw);
  const sin: number = Math.sin(yaw);
  for (const outline of def.footprints) {
    const points = outline.map((p: ReadonlyVec2): ReadonlyVec2 => ({ x: p.x * cos + p.z * sin, z: p.z * cos - p.x * sin }));
    const xs = points.map((p: ReadonlyVec2): number => p.x);
    const zs = points.map((p: ReadonlyVec2): number => p.z);
    const cx: number = (Math.min(...xs) + Math.max(...xs)) / 2;
    const cz: number = (Math.min(...zs) + Math.max(...zs)) / 2;
    let halfSide: number = Infinity;
    let a = points.at(-1);
    if (a === undefined) continue;
    for (const b of points) {
      const dx: number = b.x - a.x;
      const dz: number = b.z - a.z;
      const span: number = Math.abs(dx) + Math.abs(dz);
      if (span > 0) halfSide = Math.min(halfSide, Math.abs(dx * (cz - a.z) - dz * (cx - a.x)) / span);
      a = b;
    }
    if (Number.isFinite(halfSide) && halfSide > 0) blockers.push({ minX: x + cx - halfSide, maxX: x + cx + halfSide, minY: y, maxY: y + def.height, minZ: z + cz - halfSide, maxZ: z + cz + halfSide });
  }
}

function collectPropLights(content: Content, zone: ZoneDef, out: BounceLightSource[], blockers: BounceBox[]): void {
  const floorY: number = zone.floorHeight;
  for (const prop of zone.props) {
    if (prop.when.length > 0) continue;
    const def: PropDef | undefined = content.props.get(prop.prop);
    if (def === undefined || def.cache !== null) continue;
    const lifted: number = floorY + prop.y + liftAt(zone, prop.x, prop.z);
    const yaw: number = prop.rotationDegrees * DEGREES;
    const lamps = fixtureLights({ model: def.model, x: prop.x, y: lifted, z: prop.z, yaw, scale: def.scale });
    if (lamps.length > 0 && def.blockRadius < ZONE_BOUNCE_SCENE.minBlockRadius && def.height >= ZONE_BOUNCE_SCENE.minBlockerHeight) {
      addFixtureCores(def, prop.x, lifted, prop.z, yaw, blockers);
    }
    for (const source of lamps) {
      const power: number = Math.min(ZONE_BOUNCE_SCENE.maxPropPower, source.intensity * ZONE_BOUNCE_SCENE.propPowerScale);
      out.push({ kind: 'point', position: [source.x, source.y, source.z], color: source.color, power, reach: source.distance * ZONE_BOUNCE_SCENE.propReachScale });
    }
    if (def.light === null) continue;
    const point = lightPoint(def.light, prop.x, lifted, prop.z, yaw);
    const power: number = Math.min(ZONE_BOUNCE_SCENE.maxPropPower, def.light.intensity * ZONE_BOUNCE_SCENE.propPowerScale);
    if (power <= 0) continue;
    const reach: number = Math.min(ZONE_BOUNCE_SCENE.maxPropReach, Math.max(ZONE_BOUNCE_SCENE.minPropReach, def.light.distance * ZONE_BOUNCE_SCENE.propReachScale));
    out.push({
      kind: 'point',
      position: [point.x, point.y, point.z],
      color: linearColor(def.light.color),
      power,
      reach,
    });
  }
}

function collectWaypointLight(content: Content, zone: ZoneDef, out: BounceLightSource[]): void {
  const waypoint = zone.waypoint;
  if (waypoint === null) return;
  const kind = markerKind(content, 'waypoint', waypoint.marker);
  if (kind === null || kind.light.intensity <= 0) return;
  const power: number = Math.min(ZONE_BOUNCE_SCENE.maxPropPower, kind.light.intensity * ZONE_BOUNCE_SCENE.waypointPowerScale);
  if (power <= 0) return;
  const reach: number = Math.min(
    ZONE_BOUNCE_SCENE.waypointMaxReach,
    Math.max(ZONE_BOUNCE_SCENE.waypointMinReach, kind.light.distance * ZONE_BOUNCE_SCENE.waypointReachScale),
  );
  const y: number = zone.floorHeight + liftAt(zone, waypoint.x, waypoint.z) + kind.light.height;
  out.push({
    kind: 'point',
    position: [waypoint.x, y, waypoint.z],
    color: linearColor(kind.color),
    power,
    reach,
  });
}

function collectGlowSurfaceLights(content: Content, zone: ZoneDef, out: BounceLightSource[]): void {
  const cols: number = zoneColumns(zone);
  const rows: number = zoneRows(zone);
  if (cols <= 0 || rows <= 0) return;
  const cs: number = zone.cellSize;
  const floorY: number = zone.floorHeight;

  const tileCache: Map<string, { readonly key: string; readonly color: BounceColor; readonly product: number } | null> = new Map();
  const grid: (GlowCell | null)[] = Array.from<GlowCell | null>({ length: cols * rows }).fill(null);
  let foundAny: boolean = false;

  for (let row: number = 0; row < rows; row += 1) {
    for (let col: number = 0; col < cols; col += 1) {
      const tile: string = tileAtCell(zone, col, row);
      if (tile === '') continue;
      let cached = tileCache.get(tile);
      if (cached === undefined) {
        const info = glowForTile(content, zone, tile);
        cached = info === null ? null : { key: info.key, color: linearColor(info.glow.color), product: info.product };
        tileCache.set(tile, cached);
      }
      if (cached === null) continue;
      const cx: number = (col + 0.5) * cs;
      const cz: number = (row + 0.5) * cs;
      grid[row * cols + col] = { key: cached.key, color: cached.color, product: cached.product, lift: liftAt(zone, cx, cz) };
      foundAny = true;
    }
  }
  if (!foundAny) return;

  const used: Uint8Array = new Uint8Array(cols * rows);
  const maxSpan: number = ZONE_BOUNCE_SCENE.glowMaxPatchCells;
  const maxStep: number = ZONE_BOUNCE_SCENE.glowMaxElevationStep;

  for (let row: number = 0; row < rows; row += 1) {
    for (let col: number = 0; col < cols; col += 1) {
      const idx: number = row * cols + col;
      if (used[idx] === 1) continue;
      const seed: GlowCell | null | undefined = grid[idx];
      if (seed === null || seed === undefined) continue;

      let width: number = 1;
      while (width < maxSpan && col + width < cols) {
        const nIdx: number = row * cols + (col + width);
        const next: GlowCell | null | undefined = grid[nIdx];
        if (used[nIdx] === 1 || next === null || next === undefined || next.key !== seed.key || Math.abs(next.lift - seed.lift) > maxStep) break;
        width += 1;
      }

      let depth: number = 1;
      while (depth < maxSpan && row + depth < rows) {
        let rowOk: boolean = true;
        for (let dx: number = 0; dx < width; dx += 1) {
          const nIdx: number = (row + depth) * cols + (col + dx);
          const next: GlowCell | null | undefined = grid[nIdx];
          if (used[nIdx] === 1 || next === null || next === undefined || next.key !== seed.key || Math.abs(next.lift - seed.lift) > maxStep) {
            rowOk = false;
            break;
          }
        }
        if (!rowOk) break;
        depth += 1;
      }

      let liftSum: number = 0;
      for (let dz: number = 0; dz < depth; dz += 1) {
        for (let dx: number = 0; dx < width; dx += 1) {
          const cIdx: number = (row + dz) * cols + (col + dx);
          used[cIdx] = 1;
          liftSum += grid[cIdx]?.lift ?? seed.lift;
        }
      }
      const avgLift: number = liftSum / (width * depth);
      const spanX: number = width * cs;
      const spanZ: number = depth * cs;
      const area: number = spanX * spanZ;
      const rootArea: number = Math.sqrt(area);
      const power: number = seed.product * rootArea * ZONE_BOUNCE_SCENE.glowPowerScale;
      const reach: number = Math.min(ZONE_BOUNCE_SCENE.glowMaxReach, ZONE_BOUNCE_SCENE.glowReachBase + rootArea * ZONE_BOUNCE_SCENE.glowReachAreaScale);
      out.push({
        kind: 'rect',
        center: [(col + width * 0.5) * cs, floorY + avgLift + ZONE_BOUNCE_SCENE.glowLift, (row + depth * 0.5) * cs],
        axisU: [spanX, 0, 0],
        axisV: [0, 0, spanZ],
        color: seed.color,
        power,
        reach,
        samplesU: Math.min(3, width),
        samplesV: Math.min(3, depth),
        facing: { normal: [0, 1, 0], frontBias: ZONE_BOUNCE_SCENE.glowFrontBias, backCutoff: ZONE_BOUNCE_SCENE.glowBackCutoff },
      });
    }
  }
}

function collectFallLights(content: Content, zone: ZoneDef, out: BounceLightSource[]): void {
  const floorY: number = zone.floorHeight;
  for (const fall of zone.falls) {
    const glow: SurfaceGlow | null = content.surfaces.get(fall.surface)?.glow ?? null;
    if (glow === null) continue;
    const yaw: number = fall.facingDegrees * DEGREES;
    const nx: number = Math.sin(yaw);
    const nz: number = Math.cos(yaw);
    const probeX: number = nx * ZONE_BOUNCE_SCENE.fallProbe;
    const probeZ: number = nz * ZONE_BOUNCE_SCENE.fallProbe;
    const top: number = liftAt(zone, fall.x - probeX, fall.z - probeZ);
    const bottom: number = liftAt(zone, fall.x + probeX, fall.z + probeZ);
    const startY: number = floorY + top + ZONE_BOUNCE_SCENE.fallLift;
    const endY: number = floorY + bottom + ZONE_BOUNCE_SCENE.fallLift;
    const power: number = glow.strength * fall.width * ZONE_BOUNCE_SCENE.fallPowerScale;
    if (power <= 0) continue;
    out.push({
      kind: 'line',
      start: [fall.x + nx * ZONE_BOUNCE_SCENE.fallOutset, startY, fall.z + nz * ZONE_BOUNCE_SCENE.fallOutset],
      end: [fall.x + nx * (ZONE_BOUNCE_SCENE.fallOutset + 0.5), endY, fall.z + nz * (ZONE_BOUNCE_SCENE.fallOutset + 0.5)],
      color: linearColor(glow.color),
      power,
      reach: ZONE_BOUNCE_SCENE.fallReach,
      samples: ZONE_BOUNCE_SCENE.fallSamples,
      facing: { normal: [nx, 0.15, nz], frontBias: ZONE_BOUNCE_SCENE.fallFrontBias },
    });
  }
}

function collectBlockers(content: Content, zone: ZoneDef, blockers: BounceBox[]): void {
  const floorY: number = zone.floorHeight;
  const cs: number = zone.cellSize;
  const halfCell: number = cs * 0.5;

  if (zone.walls !== null) {
    const tallProp: string | undefined = zone.walls.tall[0];
    const tallHeight: number = (tallProp === undefined ? undefined : content.props.get(tallProp)?.height) ?? ZONE_BOUNCE_SCENE.defaultTallWallHeight;
    const lowHeight: number = content.props.get(zone.walls.low)?.height ?? ZONE_BOUNCE_SCENE.defaultLowWallHeight;
    const thick: number = zone.walls.halfThickness;
    for (const edge of wallEdges(zone)) {
      const baseY: number = floorY + liftAt(zone, edge.x, edge.z);
      const height: number = edge.tall ? tallHeight : lowHeight;
      if (height < ZONE_BOUNCE_SCENE.minBlockerHeight) continue;
      const alongZ: boolean = edge.side === 'west' || edge.side === 'east';
      const hx: number = alongZ ? thick : halfCell;
      const hz: number = alongZ ? halfCell : thick;
      blockers.push({ minX: edge.x - hx, maxX: edge.x + hx, minY: baseY, maxY: baseY + height, minZ: edge.z - hz, maxZ: edge.z + hz });
    }
    const cornerHeight: number = content.props.get(zone.walls.corner)?.height ?? tallHeight;
    if (cornerHeight >= ZONE_BOUNCE_SCENE.minBlockerHeight) {
      for (const corner of wallCorners(zone)) {
        const baseY: number = floorY + liftAt(zone, corner.x, corner.z);
        blockers.push({
          minX: corner.x - CORNER_PILLAR_RADIUS,
          maxX: corner.x + CORNER_PILLAR_RADIUS,
          minY: baseY,
          maxY: baseY + cornerHeight,
          minZ: corner.z - CORNER_PILLAR_RADIUS,
          maxZ: corner.z + CORNER_PILLAR_RADIUS,
        });
      }
    }
  }

  for (const prop of zone.props) {
    if (prop.when.length > 0) continue;
    const def: PropDef | undefined = content.props.get(prop.prop);
    if (def === undefined || def.cache !== null || def.light !== null || def.climb !== null) continue;
    if (def.blockRadius < ZONE_BOUNCE_SCENE.minBlockRadius || def.height < ZONE_BOUNCE_SCENE.minBlockerHeight) continue;
    const baseY: number = floorY + prop.y + liftAt(zone, prop.x, prop.z);
    pushRotatedFootprintBoxes(def, prop.x, baseY, prop.z, prop.rotationDegrees, 1, blockers);
  }

  for (const piece of barrierPieces(zone, content.props)) {
    if (!piece.collide) continue;
    const def: PropDef | undefined = content.props.get(piece.prop);
    if (def === undefined || def.light !== null) continue;
    const baseY: number = floorY + liftAt(zone, piece.x, piece.z);
    pushRotatedFootprintBoxes(def, piece.x, baseY, piece.z, piece.rotationDegrees, piece.size, blockers);
  }

  for (const rock of cliffRocks(zone, content.props)) {
    const def: PropDef | undefined = content.props.get(rock.prop);
    if (def === undefined || def.light !== null) continue;
    const baseY: number = floorY + liftAt(zone, rock.x, rock.z);
    pushRotatedFootprintBoxes(def, rock.x, baseY, rock.z, rock.rotationDegrees, rock.size, blockers);
  }

  if (zone.terrain !== null) {
    const cols: number = zoneColumns(zone);
    const rows: number = zoneRows(zone);
    for (let row: number = 0; row < rows; row += 1) {
      for (let col: number = 0; col < cols; col += 1) {
        if (isFloorCell(zone, col, row)) continue;
        const cx: number = (col + 0.5) * cs;
        const cz: number = (row + 0.5) * cs;
        const cellH: number = tileHeight(zone, col, row, cx, cz);
        let minNeighborFloor: number = Infinity;
        for (const [dc, dr] of CARDINALS) {
          const nc: number = col + dc;
          const nr: number = row + dr;
          if (!isFloorCell(zone, nc, nr)) continue;
          const nH: number = tileHeight(zone, nc, nr, (nc + 0.5) * cs, (nr + 0.5) * cs);
          if (nH < minNeighborFloor) minNeighborFloor = nH;
        }
        if (minNeighborFloor === Infinity || cellH - minNeighborFloor < ZONE_BOUNCE_SCENE.cliffMinRise) continue;
        blockers.push({
          minX: col * cs,
          maxX: (col + 1) * cs,
          minY: minNeighborFloor,
          maxY: cellH + ZONE_BOUNCE_SCENE.cliffTopPad,
          minZ: row * cs,
          maxZ: (row + 1) * cs,
        });
      }
    }
  }
}

function buildGroundGrid(zone: ZoneDef): BounceGroundGrid | null {
  if (zone.terrain === null) return null;
  const tileCols: number = zoneColumns(zone);
  const tileRows: number = zoneRows(zone);
  if (tileCols <= 0 || tileRows <= 0) return null;
  const cs: number = zone.cellSize;
  const cols: number = tileCols + 1;
  const rows: number = tileRows + 1;
  const heights: Float32Array = new Float32Array(cols * rows);
  const floorY: number = zone.floorHeight;
  for (let row: number = 0; row < rows; row += 1) {
    const z: number = row * cs;
    for (let col: number = 0; col < cols; col += 1) {
      heights[row * cols + col] = floorY + liftAt(zone, col * cs, z);
    }
  }
  return {
    minX: 0,
    minZ: 0,
    spanX: tileCols * cs,
    spanZ: tileRows * cs,
    cols,
    rows,
    heights,
  };
}

export function buildZoneBounceScene(content: Content, zone: ZoneDef): BounceScene | null {
  if (zone.kind === 'void') return null;
  const lights: BounceLightSource[] = [];
  const blockers: BounceBox[] = [];
  collectPropLights(content, zone, lights, blockers);
  collectWaypointLight(content, zone, lights);
  collectGlowSurfaceLights(content, zone, lights);
  collectFallLights(content, zone, lights);
  if (lights.length === 0) return null;

  collectBlockers(content, zone, blockers);
  const ground: BounceGroundGrid | null = buildGroundGrid(zone);
  const width: number = zoneColumns(zone) * zone.cellSize;
  const depth: number = zoneRows(zone) * zone.cellSize;
  const pageMetres: number = width * depth <= ZONE_BOUNCE_SCENE.compactMaxArea ? ZONE_BOUNCE_SCENE.compactPageMetres : ZONE_BOUNCE_SCENE.pageMetres;
  return {
    lights,
    blockers,
    settings: {
      bounds: { minX: 0, maxX: width, minZ: 0, maxZ: depth },
      ...(ground === null ? {} : { ground }),
      includeAutoBounce: true,
      pageMetres,
      innerCells: ZONE_BOUNCE_SCENE.innerCells,
      dirInnerCells: ZONE_BOUNCE_SCENE.dirInnerCells,
      heights: ZONE_BOUNCE_SCENE.heights,
      topFade: ZONE_BOUNCE_SCENE.topFade,
      maxMemoryBytes: ZONE_BOUNCE_SCENE.maxMemoryBytes,
    },
  };
}
