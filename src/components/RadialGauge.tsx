'use client';

import type { MetricRange } from '@/lib/dk/stats';

interface RadialGaugeProps {
  label: string;
  value: number | undefined;
  max: number;
  unit: string;
  color: string;
  digits?: number;
  allowNegative?: boolean;
  sessionRange?: MetricRange;
}

function fmt(val: number | null, digits: number): string {
  return val === null ? '—' : val.toFixed(digits);
}

export function RadialGauge({
  label,
  value,
  max,
  unit,
  color,
  digits = 1,
  allowNegative = false,
  sessionRange,
}: RadialGaugeProps) {
  const radius = 30;
  const circumference = 2 * Math.PI * radius;
  const clampedRatio =
    value === undefined
      ? 0
      : allowNegative
        ? Math.min(1, Math.max(0, (value + max) / (2 * max)))
        : Math.min(1, Math.max(0, value / max));
  const strokeDashoffset = circumference * (1 - clampedRatio);

  return (
    <div className="gauge-card">
      <svg viewBox="0 0 80 80" className="gauge-svg" aria-hidden="true">
        <circle
          cx="40"
          cy="40"
          r={radius}
          fill="none"
          stroke="rgba(148, 163, 184, 0.16)"
          strokeWidth="7"
        />
        <circle
          cx="40"
          cy="40"
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth="7"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={strokeDashoffset}
          transform="rotate(-90 40 40)"
          style={{
            transition: 'stroke-dashoffset 320ms cubic-bezier(0.22, 1, 0.36, 1)',
            filter: `drop-shadow(0 0 6px ${color}66)`,
          }}
        />
        <text x="40" y="42" textAnchor="middle" className="gauge-value-text">
          {value !== undefined ? value.toFixed(digits) : '—'}
        </text>
        <text x="40" y="54" textAnchor="middle" className="gauge-unit-text">
          {unit}
        </text>
      </svg>
      <div className="gauge-label">{label}</div>
      {sessionRange && (
        <div className="gauge-range" title="Session Min / Avg / Max">
          <span>{fmt(sessionRange.min, digits)}</span>
          <span className="gauge-range-avg">{fmt(sessionRange.avg, digits)}</span>
          <span>{fmt(sessionRange.max, digits)}</span>
        </div>
      )}
    </div>
  );
}
