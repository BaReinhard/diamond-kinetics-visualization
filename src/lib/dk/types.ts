export type SessionKind = 'batting' | 'pitching';

export type DataSourceMode = 'api' | 'demo';

export interface SessionQueryOptions {
  /**
   * Optional list of Diamond Kinetics user UUIDs.
   * When provided, queries `/users/:uuids/battingSessions` or `/users/:uuids/pitchingSessions`.
   */
  userUuids?: string[];
  /**
   * Optional ISO-8601 timestamp or epoch filter passed as `lastUpdated`.
   */
  lastUpdated?: string;
  /**
   * Optional field projection passed as a comma-separated `fields` query param.
   */
  fields?: string[];
}

export interface DkSessionBase {
  uuid: string;
  userUuid: string;
  playerName?: string;
  title?: string;
  createdAt: string;
  lastUpdated: string;
  notes?: string;
  /** Preserves unmodeled fields returned by the Diamond Kinetics API. */
  raw?: Record<string, unknown>;
}

export interface BattingSession extends DkSessionBase {
  swingCount?: number;
  maxBarrelSpeedMph?: number;
  avgBarrelSpeedMph?: number;
  avgAttackAngleDeg?: number;
  avgTimeToImpactMs?: number;
}

export interface PitchingSession extends DkSessionBase {
  pitchCount?: number;
  maxVelocityMph?: number;
  avgVelocityMph?: number;
  avgSpinRateRpm?: number;
  avgExtensionFt?: number;
}

export interface DkClientConfig {
  baseUrl: string;
  apiKey?: string;
  authHeader?: string;
  authScheme?: string;
  demoMode?: boolean;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

export interface DkSessionListResult<T> {
  source: DataSourceMode;
  items: T[];
  fetchedAt: string;
}

export interface DkHealthStatus {
  ok: boolean;
  mode: DataSourceMode;
  baseUrl: string;
  configured: boolean;
  message: string;
}
