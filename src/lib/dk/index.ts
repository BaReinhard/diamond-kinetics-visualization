export { DiamondKineticsApiError, DiamondKineticsClient } from './client';
export { getStartOfTodayIso } from './date';
export { parseDkExportCsv } from './csv-export';
export { BAT_PROFILES, calculateProjectedExitVelocity } from './physics';
export type { BatProfile, BatProfileKey, ExitVelocityParams } from './physics';
export { computeMetricRange, filterSwingsByColumn, getTopSwings } from './stats';
export type { MetricRange, SwingColumnFilter, TopSwingMetric } from './stats';
export {
  DEFAULT_COMPOSITE_WEIGHTS,
  evaluateSessionComposite,
  scoreAttackAngle,
  scoreSwingComposite,
} from './scoring';
export type {
  CompositeBreakdown,
  CompositeWeights,
  ScoredSwing,
  SessionInsight,
  SwingCompositeResult,
} from './scoring';
export type { ParsedDkExport, SwingRecord } from './csv-export';
export type {
  BattingSession,
  DataSourceMode,
  DkClientConfig,
  DkHealthStatus,
  DkSessionBase,
  DkSessionListResult,
  PitchingSession,
  SessionKind,
  SessionQueryOptions,
} from './types';
