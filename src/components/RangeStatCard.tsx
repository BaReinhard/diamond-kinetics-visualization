'use client';

import type { MetricRange } from '@/lib/dk/stats';

interface RangeStatCardProps {
  label: string;
  range: MetricRange;
  unit?: string;
  digits?: number;
  accentColor?: string;
}

function fmt(val: number | null, digits: number): string {
  return val === null ? '—' : val.toFixed(digits);
}

export function RangeStatCard({
  label,
  range,
  unit = '',
  digits = 1,
  accentColor,
}: RangeStatCardProps) {
  const unitSuffix = unit ? ` ${unit}` : '';

  return (
    <div className="stat-card">
      <div className="stat-label">{label}</div>
      <div className="stat-value" style={accentColor ? { color: accentColor } : undefined}>
        {fmt(range.avg, digits)}
        <span className="stat-sub"> avg{unitSuffix}</span>
      </div>
      <div className="stat-range">
        <span>Min {fmt(range.min, digits)}</span>
        <span>Max {fmt(range.max, digits)}</span>
      </div>
    </div>
  );
}
