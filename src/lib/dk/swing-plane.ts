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

  const impactPoint: Vec3 = { x: 0, y: 2.35, z: 1.55 };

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

  // 3-phase realistic swing path:
  //   t = 0.00 -> back-shoulder launch (high hands, barrel angled up)
  //   t = 0.72 -> impact (passes through batHandle & impactPoint on attackAngle/VBA plane)
  //   t = 1.00 -> high follow-through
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

  const handleExt: Vec3 = {
    x: sideSign * 0.65,
    y: 3.15,
    z: 1.95,
  };
  const barrelExt: Vec3 = {
    x: -sideSign * 1.1,
    y: 3.65 + Math.sin(attackRad) * 0.9,
    z: 2.55,
  };

  const handleEnd: Vec3 = {
    x: sideSign * 1.45,
    y: 3.85,
    z: 0.75,
  };
  const barrelEnd: Vec3 = {
    x: sideSign * 2.65,
    y: 4.75 + Math.sin(attackRad) * 0.6,
    z: -0.25,
  };

  const lerp = (a: number, b: number, u: number) => a + (b - a) * u;
  const smooth = (u: number) => u * u * (3 - 2 * u);
  const tImpact = 0.72;

  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    if (t <= tImpact) {
      const u = t / tImpact;
      const su = smooth(u);
      // Hands slot down early, barrel drops behind and flattens onto plane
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
    } else if (t <= 0.86) {
      const u = (t - tImpact) / (0.86 - tImpact);
      const su = smooth(u);
      handlePath.push({
        x: lerp(batHandle.x, handleExt.x, su),
        y: lerp(batHandle.y, handleExt.y, su),
        z: lerp(batHandle.z, handleExt.z, su),
      });
      barrelPath.push({
        x: lerp(impactPoint.x, barrelExt.x, su),
        y: lerp(impactPoint.y, barrelExt.y, su),
        z: lerp(impactPoint.z, barrelExt.z, su),
      });
    } else {
      const u = (t - 0.86) / 0.14;
      const su = smooth(u);
      handlePath.push({
        x: lerp(handleExt.x, handleEnd.x, su),
        y: lerp(handleExt.y, handleEnd.y, su),
        z: lerp(handleExt.z, handleEnd.z, su),
      });
      barrelPath.push({
        x: lerp(barrelExt.x, barrelEnd.x, su),
        y: lerp(barrelExt.y, barrelEnd.y, su),
        z: lerp(barrelExt.z, barrelEnd.z, su),
      });
    }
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
