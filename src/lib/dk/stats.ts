export interface MetricRange {
  min: number | null;
  avg: number | null;
  max: number | null;
}

export type TopSwingMetric =
  | 'compositeScore'
  | 'potentialExitVelocity'
  | 'projectedExitVelocity'
  | 'maximumBarrelSpeed'
  | 'potentialDistance'
  | 'attackAngle'
  | 'appliedSwingPower'
  | 'triggerToImpact'
  | 'speedEfficiency';

export interface SwingColumnFilter {
  field: TopSwingMetric;
  operator: '>=' | '<=';
  threshold: number;
}

/**
 * Computes min, avg, and max across numeric values while ignoring undefined/NaN entries.
 */
export function computeMetricRange(values: Array<number | undefined>): MetricRange {
  const nums = values.filter((v): v is number => v !== undefined && Number.isFinite(v));
  if (nums.length === 0) {
    return { min: null, avg: null, max: null };
  }

  let min = nums[0];
  let max = nums[0];
  let sum = 0;

  for (const n of nums) {
    if (n < min) min = n;
    if (n > max) max = n;
    sum += n;
  }

  return {
    min,
    avg: sum / nums.length,
    max,
  };
}

/**
 * Filters swings by a single numeric column threshold (`>=` or `<=`).
 */
export function filterSwingsByColumn<T extends Partial<Record<TopSwingMetric, number>>>(
  swings: T[],
  filter?: SwingColumnFilter | null
): T[] {
  if (!filter || !Number.isFinite(filter.threshold)) {
    return swings;
  }

  return swings.filter((s) => {
    const val = s[filter.field];
    if (typeof val !== 'number' || !Number.isFinite(val)) {
      return false;
    }
    return filter.operator === '>='
      ? val >= filter.threshold
      : val <= filter.threshold;
  });
}

/**
 * Returns the top N swings matching an optional column filter, sorted descending by the specified metric.
 */
export function getTopSwings<T extends Partial<Record<TopSwingMetric, number>>>(
  swings: T[],
  metric: TopSwingMetric = 'potentialExitVelocity',
  limit = 10,
  filter?: SwingColumnFilter | null
): T[] {
  return filterSwingsByColumn(swings, filter)
    .filter((s) => typeof s[metric] === 'number' && Number.isFinite(s[metric]))
    .sort((a, b) => (b[metric] ?? -Infinity) - (a[metric] ?? -Infinity))
    .slice(0, Math.max(0, limit));
}
