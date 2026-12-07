import { DEMO_BATTING_SESSIONS, DEMO_PITCHING_SESSIONS } from './demo-data';
import {
  BattingSession,
  DataSourceMode,
  DkClientConfig,
  DkHealthStatus,
  DkSessionBase,
  DkSessionListResult,
  PitchingSession,
  SessionQueryOptions,
} from './types';

export class DiamondKineticsApiError extends Error {
  readonly status: number;
  readonly details?: unknown;

  constructor(message: string, status: number, details?: unknown) {
    super(message);
    this.name = 'DiamondKineticsApiError';
    this.status = status;
    this.details = details;
  }
}

type SessionResource = 'battingSessions' | 'pitchingSessions';

const DEFAULT_BASE_URL = 'https://api.diamondkinetics.com';
const DEFAULT_TIMEOUT_MS = 10_000;

/**
 * Server-side client for Diamond Kinetics REST resources (`/battingSessions`, `/pitchingSessions`,
 * and `/users/:uuids/...`), with built-in demo-mode fallback when credentials are not set.
 */
export class DiamondKineticsClient {
  private readonly baseUrl: string;
  private readonly apiKey?: string;
  private readonly authHeader: string;
  private readonly authScheme: string;
  private readonly demoMode: boolean;
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof fetch;

  constructor(config: DkClientConfig) {
    this.baseUrl = config.baseUrl.replace(/\/+$/, '');
    this.apiKey = config.apiKey?.trim() || undefined;
    this.authHeader = config.authHeader?.trim() || 'Authorization';
    this.authScheme = config.authScheme?.trim() ?? 'Bearer';
    this.demoMode = Boolean(config.demoMode) || !this.apiKey;
    this.timeoutMs = config.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.fetchImpl = config.fetchImpl ?? fetch;
  }

  static fromEnv(): DiamondKineticsClient {
    const rawDemo = process.env.DK_DEMO_MODE?.toLowerCase();
    const apiKey = process.env.DK_API_KEY?.trim();
    const demoMode = rawDemo === 'true' || !apiKey;

    return new DiamondKineticsClient({
      baseUrl: process.env.DK_API_BASE_URL?.trim() || DEFAULT_BASE_URL,
      apiKey,
      authHeader: process.env.DK_AUTH_HEADER?.trim() || 'Authorization',
      authScheme: process.env.DK_AUTH_SCHEME?.trim() ?? 'Bearer',
      demoMode,
    });
  }

  get mode(): DataSourceMode {
    return this.demoMode ? 'demo' : 'api';
  }

  getHealthStatus(): DkHealthStatus {
    const configured = Boolean(this.apiKey);
    if (this.demoMode) {
      return {
        ok: true,
        mode: 'demo',
        baseUrl: this.baseUrl,
        configured,
        message: configured
          ? 'Running in demo mode (DK_DEMO_MODE=true).'
          : 'Running in demo mode because DK_API_KEY is not configured.',
      };
    }

    return {
      ok: true,
      mode: 'api',
      baseUrl: this.baseUrl,
      configured,
      message: 'Configured to query the Diamond Kinetics API.',
    };
  }

  buildCollectionPath(resource: SessionResource, options?: SessionQueryOptions): string {
    const cleanUsers = (options?.userUuids ?? [])
      .map((id) => id.trim())
      .filter(Boolean);

    const basePath =
      cleanUsers.length > 0
        ? `/users/${cleanUsers.map(encodeURIComponent).join(',')}/${resource}`
        : `/${resource}`;

    return this.appendQueryParams(basePath, options);
  }

  buildItemPath(resource: SessionResource, uuid: string, fields?: string[]): string {
    const basePath = `/${resource}/${encodeURIComponent(uuid.trim())}`;
    return this.appendQueryParams(basePath, { fields });
  }

  async listBattingSessions(
    options?: SessionQueryOptions
  ): Promise<DkSessionListResult<BattingSession>> {
    return this.listSessions('battingSessions', DEMO_BATTING_SESSIONS, options);
  }

  async getBattingSession(uuid: string, fields?: string[]): Promise<BattingSession | null> {
    return this.getSession('battingSessions', uuid, DEMO_BATTING_SESSIONS, fields);
  }

  async listPitchingSessions(
    options?: SessionQueryOptions
  ): Promise<DkSessionListResult<PitchingSession>> {
    return this.listSessions('pitchingSessions', DEMO_PITCHING_SESSIONS, options);
  }

  async getPitchingSession(uuid: string, fields?: string[]): Promise<PitchingSession | null> {
    return this.getSession('pitchingSessions', uuid, DEMO_PITCHING_SESSIONS, fields);
  }

  private async listSessions<T extends DkSessionBase>(
    resource: SessionResource,
    demoItems: T[],
    options?: SessionQueryOptions
  ): Promise<DkSessionListResult<T>> {
    if (this.demoMode) {
      return {
        source: 'demo',
        items: filterDemoSessions(demoItems, options),
        fetchedAt: new Date().toISOString(),
      };
    }

    const path = this.buildCollectionPath(resource, options);
    const payload = await this.request<unknown>(path);
    const items = extractSessionArray<T>(payload);

    return {
      source: 'api',
      items,
      fetchedAt: new Date().toISOString(),
    };
  }

  private async getSession<T extends DkSessionBase>(
    resource: SessionResource,
    uuid: string,
    demoItems: T[],
    fields?: string[]
  ): Promise<T | null> {
    if (!uuid.trim()) {
      throw new DiamondKineticsApiError('Session UUID must not be empty.', 400);
    }

    if (this.demoMode) {
      const match = demoItems.find((item) => item.uuid === uuid.trim()) ?? null;
      return match ? applyFieldProjection(match, fields) : null;
    }

    const path = this.buildItemPath(resource, uuid, fields);
    try {
      const payload = await this.request<Record<string, unknown>>(path);
      return normalizeSession<T>(payload);
    } catch (error) {
      if (error instanceof DiamondKineticsApiError && error.status === 404) {
        return null;
      }
      throw error;
    }
  }

  private appendQueryParams(basePath: string, options?: SessionQueryOptions): string {
    const params = new URLSearchParams();
    if (options?.lastUpdated?.trim()) {
      params.set('lastUpdated', options.lastUpdated.trim());
    }
    const cleanFields = (options?.fields ?? [])
      .map((field) => field.trim())
      .filter(Boolean);
    if (cleanFields.length > 0) {
      params.set('fields', cleanFields.join(','));
    }

    const qs = params.toString();
    return qs ? `${basePath}?${qs}` : basePath;
  }

  private async request<T>(path: string): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    const headers: Record<string, string> = {
      Accept: 'application/json',
    };
    if (this.apiKey) {
      headers[this.authHeader] = this.authScheme
        ? `${this.authScheme} ${this.apiKey}`
        : this.apiKey;
    }

    try {
      const response = await this.fetchImpl(`${this.baseUrl}${path}`, {
        method: 'GET',
        headers,
        signal: controller.signal,
        cache: 'no-store',
      });

      const text = await response.text();
      const parsed = text ? safeJsonParse(text) : undefined;

      if (!response.ok) {
        throw new DiamondKineticsApiError(
          `Diamond Kinetics API returned HTTP ${response.status} for ${path}`,
          response.status,
          parsed ?? text
        );
      }

      return parsed as T;
    } catch (error) {
      if (error instanceof DiamondKineticsApiError) {
        throw error;
      }
      if (error instanceof Error && error.name === 'AbortError') {
        throw new DiamondKineticsApiError(
          `Diamond Kinetics API request timed out after ${this.timeoutMs}ms`,
          504
        );
      }
      throw new DiamondKineticsApiError(
        error instanceof Error ? error.message : 'Unknown network error',
        502
      );
    } finally {
      clearTimeout(timer);
    }
  }
}

function safeJsonParse(input: string): unknown {
  try {
    return JSON.parse(input);
  } catch {
    return input;
  }
}

function extractSessionArray<T extends DkSessionBase>(payload: unknown): T[] {
  if (Array.isArray(payload)) {
    return payload.map((item) => normalizeSession<T>(item as Record<string, unknown>));
  }
  if (payload && typeof payload === 'object') {
    const record = payload as Record<string, unknown>;
    const candidate = record.items ?? record.data ?? record.sessions;
    if (Array.isArray(candidate)) {
      return candidate.map((item) => normalizeSession<T>(item as Record<string, unknown>));
    }
  }
  return [];
}

function normalizeSession<T extends DkSessionBase>(record: Record<string, unknown>): T {
  const uuid = String(record.uuid ?? record.id ?? '');
  const userUuid = String(record.userUuid ?? record.user_uuid ?? '');
  const createdAt = String(record.createdAt ?? record.created_at ?? '');
  const lastUpdated = String(record.lastUpdated ?? record.last_updated ?? createdAt);

  return {
    ...(record as Partial<T>),
    uuid,
    userUuid,
    createdAt,
    lastUpdated,
    raw: record,
  } as T;
}

function filterDemoSessions<T extends DkSessionBase>(
  items: T[],
  options?: SessionQueryOptions
): T[] {
  const userSet = new Set(
    (options?.userUuids ?? []).map((id) => id.trim()).filter(Boolean)
  );
  const sinceMs = options?.lastUpdated ? Date.parse(options.lastUpdated) : NaN;

  return items
    .filter((item) => {
      if (userSet.size > 0 && !userSet.has(item.userUuid)) {
        return false;
      }
      if (!Number.isNaN(sinceMs) && Date.parse(item.lastUpdated) < sinceMs) {
        return false;
      }
      return true;
    })
    .map((item) => applyFieldProjection(item, options?.fields));
}

function applyFieldProjection<T extends DkSessionBase>(item: T, fields?: string[]): T {
  const cleanFields = (fields ?? []).map((f) => f.trim()).filter(Boolean);
  if (cleanFields.length === 0) {
    return item;
  }

  const projected: Record<string, unknown> = {
    uuid: item.uuid,
    userUuid: item.userUuid,
    createdAt: item.createdAt,
    lastUpdated: item.lastUpdated,
  };
  for (const field of cleanFields) {
    if (field in item) {
      projected[field] = (item as Record<string, unknown>)[field];
    }
  }
  return projected as T;
}
