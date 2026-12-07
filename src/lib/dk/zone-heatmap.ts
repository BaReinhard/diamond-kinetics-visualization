import { SwingRecord } from './csv-export';

export type ZoneMetricKey =
  | 'maximumBarrelSpeed'
  | 'potentialExitVelocity'
  | 'attackAngle'
  | 'appliedSwingPower';

export interface ZoneCell {
  row: number; // 0 = top (max Z), 2 = bottom (min Z)
  col: number; // 0 = left (min X), 2 = right (max X)
  xMin: number;
  xMax: number;
  zMin: number;
  zMax: number;
  count: number;
  mean: number | undefined;
  intensity: number; // 0..1 normalized across populated cells
}

export interface ProvisionalZoneGrid {
  cells: ZoneCell[];
  bounds: { xMin: number; xMax: number; zMin: number; zMax: number };
  minMean: number | undefined;
  maxMean: number | undefined;
}

export function computeProvisionalZoneGrid(
  swings: SwingRecord[],
  metric: ZoneMetricKey,
  fixedBounds?: { xMin: number; xMax: number; zMin: number; zMax: number }
): ProvisionalZoneGrid {
  const valid = swings.filter(
    (s) =>
      s.impactLocationX !== undefined &&
      Number.isFinite(s.impactLocationX) &&
      s.impactLocationZ !== undefined &&
      Number.isFinite(s.impactLocationZ)
  );

  let bounds = fixedBounds;
  if (!bounds) {
    if (valid.length > 0) {
      const xs = valid.map((s) => s.impactLocationX as number);
      const zs = valid.map((s) => s.impactLocationZ as number);
      const rawXMin = Math.min(...xs);
      const rawXMax = Math.max(...xs);
      const rawZMin = Math.min(...zs);
      const rawZMax = Math.max(...zs);
      const xPad = Math.max(1, (rawXMax - rawXMin) * 0.08);
      const zPad = Math.max(1, (rawZMax - rawZMin) * 0.08);
      bounds = {
        xMin: rawXMin - xPad,
        xMax: rawXMax + xPad,
        zMin: rawZMin - zPad,
        zMax: rawZMax + zPad,
      };
    } else {
      bounds = { xMin: -40, xMax: 20, zMin: -40, zMax: 15 };
    }
  }

  const colW = (bounds.xMax - bounds.xMin) / 3;
  const rowH = (bounds.zMax - bounds.zMin) / 3;
  const cells: ZoneCell[] = [];

  for (let row = 0; row < 3; row += 1) {
    const zMax = bounds.zMax - row * rowH;
    const zMin = bounds.zMax - (row + 1) * rowH;
    for (let col = 0; col < 3; col += 1) {
      const xMin = bounds.xMin + col * colW;
      const xMax = bounds.xMin + (col + 1) * colW;

      const inCell = valid.filter((s) => {
        const x = s.impactLocationX as number;
        const z = s.impactLocationZ as number;
        const inX = col === 2 ? x >= xMin && x <= xMax : x >= xMin && x < xMax;
        const inZ = row === 2 ? z >= zMin && z <= zMax : z > zMin && z <= zMax;
        return inX && inZ;
      });

      const vals = inCell
        .map((s) => s[metric])
        .filter((v): v is number => v !== undefined && Number.isFinite(v));
      const mean =
        vals.length > 0 ? vals.reduce((acc, v) => acc + v, 0) / vals.length : undefined;

      cells.push({
        row,
        col,
        xMin,
        xMax,
        zMin,
        zMax,
        count: inCell.length,
        mean,
        intensity: 0,
      });
    }
  }

  const means = cells
    .map((c) => c.mean)
    .filter((m): m is number => m !== undefined);
  const minMean = means.length > 0 ? Math.min(...means) : undefined;
  const maxMean = means.length > 0 ? Math.max(...means) : undefined;

  if (minMean !== undefined && maxMean !== undefined) {
    const span = maxMean - minMean;
    cells.forEach((c) => {
      if (c.mean !== undefined) {
        c.intensity = span > 0 ? (c.mean - minMean) / span : 0.65;
      }
    });
  }

  return { cells, bounds, minMean, maxMean };
}
