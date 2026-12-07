import { SwingRecord } from './csv-export';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface SwingPlaneGeometry {
  impactPoint: Vec3;
  batHandle: Vec3;
  batBarrelTip: Vec3;
  barrelPath: Vec3[];
  handlePath: Vec3[];
  launchPath: Vec3[];
  launchWedgeArc: Vec3[];
}

const DEG2RAD = Math.PI / 180;

/**
 * Generates an illustrative 3D swing-plane ribbon, bat orientation, and
 * ball-launch trajectory from single-point DK scalar metrics.
 *
 * Scene convention (feet, centered at home plate):
 *   x = lateral (catcher's view: +x right, -x left)
 *   y = height above ground
 *   z = depth toward pitcher (+z mound, -z catcher)
 */
export function buildSwingPlaneGeometry(
  swing: SwingRecord,
  steps = 36
): SwingPlaneGeometry {
  const attackDeg = swing.attackAngle ?? 0;
  const vbaDeg = swing.verticalBatAngle ?? -20;
  const distZoneIn = swing.distanceInTheZone ?? 32;
  const handCastIn = swing.handCast ?? 2;

  const isLefty = swing.battingOrientation.toLowerCase().includes('left');
  const sideSign = isLefty ? -1 : 1; // In Three.js Catcher's View (+z forward), -x is screen-right (Lefty box)

  const impactPoint: Vec3 = { x: 0, y: 2.35, z: 0.65 };

  const batLengthFt = 2.75; // 33-inch bat
  const sweetSpotRatio = 0.78; // ~7.2 inches from barrel tip
  const vbaRad = vbaDeg * DEG2RAD;
  const attackRad = attackDeg * DEG2RAD;

  const unitFromTipToHandle: Vec3 = {
    x: sideSign * Math.cos(vbaRad),
    y: -Math.sin(vbaRad),
    z: -0.055,
  };

  const batHandle: Vec3 = {
    x: impactPoint.x + unitFromTipToHandle.x * (batLengthFt * sweetSpotRatio),
    y: impactPoint.y + unitFromTipToHandle.y * (batLengthFt * sweetSpotRatio),
    z: impactPoint.z + unitFromTipToHandle.z * (batLengthFt * sweetSpotRatio),
  };

  const batBarrelTip: Vec3 = {
    x: impactPoint.x - unitFromTipToHandle.x * (batLengthFt * (1 - sweetSpotRatio)),
    y: impactPoint.y - unitFromTipToHandle.y * (batLengthFt * (1 - sweetSpotRatio)),
    z: impactPoint.z - unitFromTipToHandle.z * (batLengthFt * (1 - sweetSpotRatio)),
  };

  const sweepStart = -115 * DEG2RAD;
  const sweepEnd = 45 * DEG2RAD;
  const barrelRadius = Math.max(2.1, Math.min(3.4, (distZoneIn / 12) * 0.95));
  const handRadius = Math.max(0.55, Math.min(1.2, 0.7 + (handCastIn / 24) * 0.5));

  const barrelPath: Vec3[] = [];
  const handlePath: Vec3[] = [];

  const pivot: Vec3 = {
    x: sideSign * (barrelRadius * 0.85),
    y: impactPoint.y + 0.35,
    z: impactPoint.z - 0.55,
  };

  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const theta = sweepStart + (sweepEnd - sweepStart) * t;

    barrelPath.push({
      x: pivot.x - sideSign * Math.cos(theta) * barrelRadius,
      y: Math.max(
        0.4,
        pivot.y + Math.sin(theta) * Math.sin(attackRad) * barrelRadius * 0.65 - Math.cos(theta) * 0.25
      ),
      z: pivot.z + Math.sin(theta) * barrelRadius,
    });

    handlePath.push({
      x: pivot.x - sideSign * Math.cos(theta) * handRadius,
      y: Math.max(
        0.6,
        pivot.y + Math.sin(theta) * Math.sin(attackRad) * handRadius * 0.65 + 0.15
      ),
      z: pivot.z + Math.sin(theta) * handRadius,
    });
  }

  const launchAngleRad = Math.max(attackRad, 5 * DEG2RAD);
  const launchPath: Vec3[] = [];
  const launchDist = 14;
  for (let i = 0; i <= 20; i += 1) {
    const d = (launchDist * i) / 20;
    launchPath.push({
      x: impactPoint.x - sideSign * d * 0.12,
      y: impactPoint.y + Math.tan(launchAngleRad) * d - 0.015 * d * d,
      z: impactPoint.z + d,
    });
  }

  const launchWedgeArc: Vec3[] = [];
  const wedgeR = 2.2;
  for (let i = 0; i <= 12; i += 1) {
    const a = (launchAngleRad * i) / 12;
    launchWedgeArc.push({
      x: impactPoint.x - sideSign * 0.12 * Math.cos(a) * wedgeR,
      y: impactPoint.y + Math.sin(a) * wedgeR,
      z: impactPoint.z + Math.cos(a) * wedgeR,
    });
  }

  return {
    impactPoint,
    batHandle,
    batBarrelTip,
    barrelPath,
    handlePath,
    launchPath,
    launchWedgeArc,
  };
}
