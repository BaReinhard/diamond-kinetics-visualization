export type BatProfileKey = 'wood' | 'bbcor' | 'composite';

export interface BatProfile {
  key: BatProfileKey;
  label: string;
  collisionEfficiency: number;
}

export const BAT_PROFILES: Record<BatProfileKey, BatProfile> = {
  wood: {
    key: 'wood',
    label: 'Wood (q = 0.20)',
    collisionEfficiency: 0.2,
  },
  bbcor: {
    key: 'bbcor',
    label: 'BBCOR / Alloy (q = 0.22)',
    collisionEfficiency: 0.22,
  },
  composite: {
    key: 'composite',
    label: 'Composite / USSSA (q = 0.24)',
    collisionEfficiency: 0.24,
  },
};

export interface ExitVelocityParams {
  barrelSpeedMph: number;
  pitchSpeedMph?: number;
  collisionEfficiency?: number;
}

/**
 * Estimates potential exit velocity using Alan Nathan's batted-ball collision formula:
 * EV = (1 + q) * v_bat + q * v_pitch
 */
export function calculateProjectedExitVelocity({
  barrelSpeedMph,
  pitchSpeedMph = 0,
  collisionEfficiency = BAT_PROFILES.bbcor.collisionEfficiency,
}: ExitVelocityParams): number {
  const q = Math.max(0, Math.min(0.4, collisionEfficiency));
  const bat = Math.max(0, barrelSpeedMph);
  const pitch = Math.max(0, pitchSpeedMph);
  return (1 + q) * bat + q * pitch;
}
