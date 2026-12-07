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

  // Map DK impactLocationX & impactLocationZ into strike-zone coordinates (feet)
  const rawX = swing.impactLocationX ?? -8;
  const rawZ = swing.impactLocationZ ?? -12;
  const normX = Math.max(-0.85, Math.min(0.85, ((rawX - -8) / 20) * 0.75));
  const normY = Math.max(1.55, Math.min(3.35, 2.35 + ((rawZ - -12) / 18) * 0.65));

  const impactPoint: Vec3 = { x: normX, y: normY, z: 1.55 };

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

  // 2-phase swing path ending at contact (t = 1.0):
  //   t = 0.0 -> back-shoulder launch (high hands, barrel angled up)
  //   t = 1.0 -> impact (passes through batHandle & impactPoint on attackAngle/VBA plane)
  const barrelPath: Vec3[] = [];
  const handlePath: Vec3[] = [];

  const handleStart: Vec3 = {
    x: sideSign * 1.85,
    y: 4.15,
    z: -0.65,
  };
  const barrelStart: Vec3 = {
    x: sideSign * 2.05,
    y: 5.45,
    z: -1.15,
  };

  const lerp = (a: number, b: number, u: number) => a + (b - a) * u;
  const smooth = (u: number) => u * u * (3 - 2 * u);

  for (let i = 0; i <= steps; i += 1) {
    const u = i / steps;
    const su = smooth(u);
    const slotDip = Math.sin(u * Math.PI) * 0.45;
    handlePath.push({
      x: lerp(handleStart.x, batHandle.x, su),
      y: lerp(handleStart.y, batHandle.y, su) - slotDip * 0.35,
      z: lerp(handleStart.z, batHandle.z, su) - Math.sin(u * Math.PI) * 0.25,
    });
    barrelPath.push({
      x: lerp(barrelStart.x, impactPoint.x, u * u),
      y: lerp(barrelStart.y, impactPoint.y, su) - slotDip,
      z: lerp(barrelStart.z, impactPoint.z, su) - Math.sin(u * Math.PI) * 0.55,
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
