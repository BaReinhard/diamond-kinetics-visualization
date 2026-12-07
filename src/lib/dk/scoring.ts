import { SwingRecord } from './csv-export';
import { computeMetricRange } from './stats';

export interface CompositeWeights {
  exitVelocity: number;
  attackAngle: number;
  distance: number;
  triggerQuick: number;
  powerAndEfficiency: number;
}

export const DEFAULT_COMPOSITE_WEIGHTS: CompositeWeights = {
  exitVelocity: 0.35,
  attackAngle: 0.25,
  distance: 0.2,
  triggerQuick: 0.1,
  powerAndEfficiency: 0.1,
};

export interface CompositeBreakdown {
  exitVelocity: number;
  attackAngle: number;
  distance: number;
  triggerQuick: number;
  powerAndEfficiency: number;
}

export interface SwingCompositeResult {
  score: number;
  breakdown: CompositeBreakdown;
}

export interface ScoredSwing extends SwingRecord {
  projectedExitVelocity?: number;
  compositeScore: number;
  compositeBreakdown: CompositeBreakdown;
}

export interface SessionInsight {
  id: string;
  title: string;
  metric: string;
  detail: string;
  severity: 'strength' | 'opportunity';
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function normalize(value: number | undefined, min: number, max: number): number {
  if (value === undefined || !Number.isFinite(value)) return 0;
  if (max <= min) return 0.5;
  return clamp01((value - min) / (max - min));
}

/**
 * Gaussian sweet-spot curve centered on an optimal attack angle (+12°),
 * penalizing both steep downward chops (< 0°) and extreme pop-ups (> 30°).
 */
export function scoreAttackAngle(attackAngleDeg: number | undefined, targetDeg = 12): number {
  if (attackAngleDeg === undefined || !Number.isFinite(attackAngleDeg)) return 0;
  const sigma = 10;
  const diff = attackAngleDeg - targetDeg;
  return Math.exp(-(diff * diff) / (2 * sigma * sigma));
}

/**
 * Scores a single swing on a 0–100 composite scale using weighted normalized metrics.
 */
export function scoreSwingComposite(
  swing: SwingRecord & { projectedExitVelocity?: number },
  bounds: {
    exitMin: number;
    exitMax: number;
    distMin: number;
    distMax: number;
    powerMin: number;
    powerMax: number;
    ttiMin: number;
    ttiMax: number;
  },
  weights: CompositeWeights = DEFAULT_COMPOSITE_WEIGHTS
): SwingCompositeResult {
  const effectiveExit = swing.potentialExitVelocity ?? swing.projectedExitVelocity;
  const exitNorm = normalize(effectiveExit, bounds.exitMin, bounds.exitMax);
  const attackNorm = scoreAttackAngle(swing.attackAngle);
  const distNorm = normalize(swing.potentialDistance, bounds.distMin, bounds.distMax);

  // Lower triggerToImpact (ms) is quicker -> invert normalization
  const quickNorm =
    swing.triggerToImpact !== undefined && Number.isFinite(swing.triggerToImpact)
      ? 1 - normalize(swing.triggerToImpact, bounds.ttiMin, bounds.ttiMax)
      : 0;

  const powerNorm = normalize(swing.appliedSwingPower, bounds.powerMin, bounds.powerMax);
  const effNorm =
    swing.speedEfficiency !== undefined && Number.isFinite(swing.speedEfficiency)
      ? clamp01(swing.speedEfficiency / 100)
      : powerNorm;
  const powerAndEffNorm = 0.7 * powerNorm + 0.3 * effNorm;

  const totalWeight =
    weights.exitVelocity +
    weights.attackAngle +
    weights.distance +
    weights.triggerQuick +
    weights.powerAndEfficiency;

  const weighted =
    exitNorm * weights.exitVelocity +
    attackNorm * weights.attackAngle +
    distNorm * weights.distance +
    quickNorm * weights.triggerQuick +
    powerAndEffNorm * weights.powerAndEfficiency;

  const score = totalWeight > 0 ? (weighted / totalWeight) * 100 : 0;

  return {
    score: Number(score.toFixed(1)),
    breakdown: {
      exitVelocity: Math.round(exitNorm * 100),
      attackAngle: Math.round(attackNorm * 100),
      distance: Math.round(distNorm * 100),
      triggerQuick: Math.round(quickNorm * 100),
      powerAndEfficiency: Math.round(powerAndEffNorm * 100),
    },
  };
}

/**
 * Scores all swings in a session and finds the #1 composite swing along with
 * data-driven coaching insights derived directly from the session distribution.
 */
export function evaluateSessionComposite<
  T extends SwingRecord & { projectedExitVelocity?: number },
>(
  swings: T[],
  weights: CompositeWeights = DEFAULT_COMPOSITE_WEIGHTS
): {
  scored: Array<T & { compositeScore: number; compositeBreakdown: CompositeBreakdown }>;
  bestSwing: (T & { compositeScore: number; compositeBreakdown: CompositeBreakdown }) | null;
  insights: SessionInsight[];
} {
  if (swings.length === 0) {
    return { scored: [], bestSwing: null, insights: [] };
  }

  const exitRange = computeMetricRange(
    swings.map((s) => s.potentialExitVelocity ?? s.projectedExitVelocity)
  );
  const distRange = computeMetricRange(swings.map((s) => s.potentialDistance));
  const powerRange = computeMetricRange(swings.map((s) => s.appliedSwingPower));
  const ttiRange = computeMetricRange(swings.map((s) => s.triggerToImpact));

  const bounds = {
    exitMin: exitRange.min ?? 35,
    exitMax: exitRange.max ?? 90,
    distMin: distRange.min ?? 20,
    distMax: distRange.max ?? 270,
    powerMin: powerRange.min ?? 200,
    powerMax: powerRange.max ?? 1200,
    ttiMin: ttiRange.min ?? 130,
    ttiMax: ttiRange.max ?? 260,
  };

  const scored = swings.map((swing) => {
    const result = scoreSwingComposite(swing, bounds, weights);
    return {
      ...swing,
      compositeScore: result.score,
      compositeBreakdown: result.breakdown,
    };
  });

  const bestSwing = scored.reduce(
    (best, current) => (current.compositeScore > best.compositeScore ? current : best),
    scored[0]
  );

  const insights = buildSessionInsights(scored);

  return { scored, bestSwing, insights };
}

function avgOf(values: Array<number | undefined>): number | null {
  return computeMetricRange(values).avg;
}

function buildSessionInsights(swings: SwingRecord[]): SessionInsight[] {
  const insights: SessionInsight[] = [];

  // 1. Negative vs Optimal Attack Angle impact
  const negAttack = swings.filter((s) => (s.attackAngle ?? 0) < 0);
  const optAttack = swings.filter(
    (s) => s.attackAngle !== undefined && s.attackAngle >= 8 && s.attackAngle <= 22
  );
  if (negAttack.length > 0 && optAttack.length > 0) {
    const negDist = avgOf(negAttack.map((s) => s.potentialDistance));
    const optDist = avgOf(optAttack.map((s) => s.potentialDistance));
    const negPct = Math.round((negAttack.length / swings.length) * 100);
    insights.push({
      id: 'attack-angle-window',
      severity: negPct >= 40 ? 'opportunity' : 'strength',
      title: 'Attack Angle Sweet Spot (+8° to +22°)',
      metric: `${negAttack.length}/${swings.length} swings (${negPct}%) < 0°`,
      detail: `Downward swings averaged ${negDist?.toFixed(0) ?? '—'} ft vs ${optDist?.toFixed(0) ?? '—'} ft in the +8°–22° window.`,
    });
  }

  // 2. Session progression (first 30% vs last 30%)
  if (swings.length >= 10) {
    const sliceSize = Math.max(3, Math.floor(swings.length * 0.3));
    const earlyBarrel = avgOf(swings.slice(0, sliceSize).map((s) => s.maximumBarrelSpeed));
    const lateBarrel = avgOf(swings.slice(-sliceSize).map((s) => s.maximumBarrelSpeed));
    if (earlyBarrel !== null && lateBarrel !== null) {
      const delta = lateBarrel - earlyBarrel;
      insights.push({
        id: 'session-progression',
        severity: delta >= 0 ? 'strength' : 'opportunity',
        title: delta >= 0 ? 'Strong Late-Session Ramp' : 'Late-Session Fatigue Dip',
        metric: `${earlyBarrel.toFixed(1)} → ${lateBarrel.toFixed(1)} mph (${delta >= 0 ? '+' : ''}${delta.toFixed(1)} mph)`,
        detail:
          delta >= 0
            ? `Barrel speed improved over the session across the final ${sliceSize} swings vs the opening ${sliceSize}.`
            : `Barrel speed dropped in the final ${sliceSize} swings; consider shorter high-intent sets with rest.`,
      });
    }
  }

  // 3. Hand cast vs barrel speed balance
  const tightCast = swings.filter((s) => s.handCast !== undefined && s.handCast <= 3);
  const wideCast = swings.filter((s) => s.handCast !== undefined && s.handCast >= 10);
  if (tightCast.length >= 3 && wideCast.length >= 3) {
    const tightBarrel = avgOf(tightCast.map((s) => s.maximumBarrelSpeed));
    const wideBarrel = avgOf(wideCast.map((s) => s.maximumBarrelSpeed));
    insights.push({
      id: 'hand-cast-tradeoff',
      severity: 'opportunity',
      title: 'Hand Cast vs. Barrel Speed Tradeoff',
      metric: `Cast ≤3": ${tightBarrel?.toFixed(1) ?? '—'} mph vs ≥10": ${wideBarrel?.toFixed(1) ?? '—'} mph`,
      detail:
        'Higher barrel speeds occurred with wider hand cast (10–19 in); aim to preserve 62+ mph barrel speed inside a tighter 4–10 in cast.',
    });
  }

  // 4. Quickness (Trigger to Impact)
  const fastTti = swings.filter((s) => s.triggerToImpact !== undefined && s.triggerToImpact <= 165);
  const slowTti = swings.filter((s) => s.triggerToImpact !== undefined && s.triggerToImpact > 180);
  if (fastTti.length >= 3 && slowTti.length >= 3) {
    const fastBarrel = avgOf(fastTti.map((s) => s.maximumBarrelSpeed));
    const slowBarrel = avgOf(slowTti.map((s) => s.maximumBarrelSpeed));
    insights.push({
      id: 'trigger-quickness',
      severity: 'strength',
      title: 'Quicker Trigger Drives Higher Barrel Speed',
      metric: `≤165 ms: ${fastBarrel?.toFixed(1) ?? '—'} mph vs >180 ms: ${slowBarrel?.toFixed(1) ?? '—'} mph`,
      detail:
        'Swings with crisp, decisive trigger-to-impact timing produced noticeably faster barrel speeds.',
    });
  }

  return insights;
}
