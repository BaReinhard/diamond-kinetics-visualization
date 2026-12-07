'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  BattingSession,
  DkHealthStatus,
  DkSessionListResult,
  PitchingSession,
  SessionKind,
} from '@/lib/dk';
import {
  calculateProjectedExitVelocity,
  computeMetricRange,
  getStartOfTodayIso,
} from '@/lib/dk';
import { DEMO_BATTING_SESSIONS, DEMO_PITCHING_SESSIONS } from '@/lib/dk/demo-data';
import { SwingVisualizer } from './SwingVisualizer';
import { PlayerComparisonView } from './PlayerComparisonView';
import { CopyIdButton } from './CopyIdButton';
import { RangeStatCard } from './RangeStatCard';

type DashboardTab = SessionKind | 'visualizer' | 'compare';
type AnySession = BattingSession | PitchingSession;

function isBattingSession(session: AnySession, kind: SessionKind): session is BattingSession {
  return kind === 'batting';
}

export function SessionDashboard() {
  const [tab, setTab] = useState<DashboardTab>('visualizer');
  const [userUuidsInput, setUserUuidsInput] = useState('');
  const [lastUpdatedInput, setLastUpdatedInput] = useState('');
  const [sessions, setSessions] = useState<AnySession[]>([]);
  const [selectedUuid, setSelectedUuid] = useState<string | null>(null);
  const [health, setHealth] = useState<DkHealthStatus | null>(null);
  const [source, setSource] = useState<'api' | 'demo'>('demo');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadHealth = useCallback(async () => {
    try {
      const res = await fetch('/api/dk/health', { cache: 'no-store' });
      if (res.ok && res.headers.get('content-type')?.includes('application/json')) {
        const data = (await res.json()) as DkHealthStatus;
        setHealth(data);
      }
    } catch {
      // Health check failure will be surfaced if session fetch also fails.
    }
  }, []);

  const loadSessions = useCallback(async (kind: SessionKind) => {
    setLoading(true);
    setError(null);

    const endpoint =
      kind === 'batting' ? '/api/dk/batting-sessions' : '/api/dk/pitching-sessions';
    const params = new URLSearchParams();
    if (userUuidsInput.trim()) {
      params.set('userUuids', userUuidsInput.trim());
    }
    if (kind === 'batting') {
      // Explicitly send empty string when cleared so the API does not re-apply today's default.
      params.set('lastUpdated', lastUpdatedInput.trim());
    } else if (lastUpdatedInput.trim()) {
      params.set('lastUpdated', lastUpdatedInput.trim());
    }

    const url = params.toString() ? `${endpoint}?${params.toString()}` : endpoint;

    try {
      const res = await fetch(url, { cache: 'no-store' });
      const isJson = res.headers.get('content-type')?.includes('application/json') ?? false;
      if (!res.ok || !isJson) {
        if (!isJson) {
          const demoSessions =
            tab === 'batting' ? DEMO_BATTING_SESSIONS : DEMO_PITCHING_SESSIONS;
          setSessions(demoSessions);
          setSource('demo');
          setSelectedUuid(demoSessions[0]?.uuid ?? null);
          return;
        }
        const payload = await res.json();
        throw new Error(payload?.error || `Request failed with HTTP ${res.status}`);
      }
      const payload = await res.json();

      const typed = payload as DkSessionListResult<AnySession>;
      setSessions(typed.items);
      setSource(typed.source);
      setSelectedUuid((prev) =>
        typed.items.some((item) => item.uuid === prev)
          ? prev
          : typed.items[0]?.uuid ?? null
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load sessions');
      setSessions([]);
      setSelectedUuid(null);
    } finally {
      setLoading(false);
    }
  }, [userUuidsInput, lastUpdatedInput]);

  useEffect(() => {
    setLastUpdatedInput(getStartOfTodayIso());
    void loadHealth();
  }, [loadHealth]);

  useEffect(() => {
    if (tab === 'batting' || tab === 'pitching') {
      void loadSessions(tab);
    }
  }, [tab, loadSessions]);

  const selectedSession = useMemo(
    () => sessions.find((s) => s.uuid === selectedUuid) ?? null,
    [sessions, selectedUuid]
  );

  const apiKind: SessionKind = tab === 'pitching' ? 'pitching' : 'batting';

  const apiSummary = useMemo(() => {
    if (apiKind === 'batting') {
      const batting = sessions as BattingSession[];
      const totalSwings = batting.reduce((sum, s) => sum + (s.swingCount ?? 0), 0);
      const barrelRange = computeMetricRange(batting.map((s) => s.avgBarrelSpeedMph));
      const peakBarrelRange = computeMetricRange(batting.map((s) => s.maxBarrelSpeedMph));
      const estEvRange = computeMetricRange(
        batting.map((s) =>
          s.maxBarrelSpeedMph != null
            ? calculateProjectedExitVelocity({
                barrelSpeedMph: s.maxBarrelSpeedMph,
                pitchSpeedMph: 0,
              })
            : undefined
        )
      );
      return {
        countLabel: 'Total Swings',
        countValue: String(totalSwings),
        cards: [
          { label: 'Avg Barrel Speed', range: barrelRange, unit: 'mph', accentColor: '#38bdf8' },
          { label: 'Peak Barrel Speed', range: peakBarrelRange, unit: 'mph' },
          { label: 'Est. Peak EV (Tee)', range: estEvRange, unit: 'mph', accentColor: '#c084fc' },
        ],
      };
    }

    const pitching = sessions as PitchingSession[];
    const totalPitches = pitching.reduce((sum, s) => sum + (s.pitchCount ?? 0), 0);
    const avgVeloRange = computeMetricRange(pitching.map((s) => s.avgVelocityMph));
    const peakVeloRange = computeMetricRange(pitching.map((s) => s.maxVelocityMph));
    const spinRange = computeMetricRange(pitching.map((s) => s.avgSpinRateRpm));
    return {
      countLabel: 'Total Pitches',
      countValue: String(totalPitches),
      cards: [
        { label: 'Avg Velocity', range: avgVeloRange, unit: 'mph', accentColor: '#38bdf8' },
        { label: 'Peak Velocity', range: peakVeloRange, unit: 'mph' },
        { label: 'Avg Spin Rate', range: spinRange, unit: 'rpm', digits: 0 },
      ],
    };
  }, [apiKind, sessions]);

  return (
    <main className="container">
      <header className="header">
        <div>
          <h1 className="title">Diamond Kinetics Telemetry Hub</h1>
          <p className="subtitle">
            Swing CSV export visualizer &amp; server-side integration for{' '}
            <code>/battingSessions</code> &amp; <code>/pitchingSessions</code>
          </p>
        </div>

        <div
          className={`badge ${source === 'api' ? 'badge-api' : 'badge-demo'}`}
          title={health?.message}
        >
          <span>{source === 'api' ? 'Live DK API' : 'Demo Mode'}</span>
        </div>
      </header>

      <section className="toolbar" aria-label="Workspace navigation and filters">
        <div className="tabs" role="tablist" aria-label="View selection">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'visualizer'}
            className={`tab ${tab === 'visualizer' ? 'active' : ''}`}
            onClick={() => setTab('visualizer')}
          >
            Swing Visualizer (CSV)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'compare'}
            className={`tab ${tab === 'compare' ? 'active' : ''}`}
            onClick={() => setTab('compare')}
          >
            Player Comparison
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'batting'}
            className={`tab ${tab === 'batting' ? 'active' : ''}`}
            onClick={() => setTab('batting')}
          >
            Batting Sessions (API)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'pitching'}
            className={`tab ${tab === 'pitching' ? 'active' : ''}`}
            onClick={() => setTab('pitching')}
          >
            Pitching Sessions (API)
          </button>
        </div>

        {tab !== 'visualizer' && (
          <>
            <div className="field">
              <label htmlFor="user-uuids">User UUIDs (comma-separated)</label>
              <input
                id="user-uuids"
                className="input"
                type="text"
                placeholder="e.g. 11111111-2222-4333-8444-555555555501"
                value={userUuidsInput}
                onChange={(e) => setUserUuidsInput(e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="last-updated">Updated Since (ISO-8601)</label>
              <input
                id="last-updated"
                className="input"
                type="text"
                placeholder="e.g. 2026-12-05T00:00:00Z"
                value={lastUpdatedInput}
                onChange={(e) => setLastUpdatedInput(e.target.value)}
              />
            </div>

            <button
              type="button"
              className="button"
              onClick={() => void loadSessions(apiKind)}
              disabled={loading}
            >
              {loading ? 'Loading...' : 'Refresh'}
            </button>

            {(userUuidsInput || lastUpdatedInput) && (
              <button
                type="button"
                className="button secondary"
                onClick={() => {
                  setUserUuidsInput('');
                  setLastUpdatedInput('');
                }}
              >
                Clear
              </button>
            )}
          </>
        )}
      </section>

      {tab === 'visualizer' ? (
        <SwingVisualizer />
      ) : tab === 'compare' ? (
        <PlayerComparisonView />
      ) : (
        <>
          {error && <div className="error-banner">{error}</div>}

          <section className="summary-grid" aria-label="Session summary metrics">
            <div className="stat-card">
              <div className="stat-label">Sessions</div>
              <div className="stat-value">{sessions.length}</div>
              <div className="stat-range">
                <span>
                  {apiSummary.countLabel}: {apiSummary.countValue}
                </span>
              </div>
            </div>
            {apiSummary.cards.map((card) => (
              <RangeStatCard
                key={card.label}
                label={card.label}
                range={card.range}
                unit={card.unit}
                digits={card.digits}
                accentColor={card.accentColor}
              />
            ))}
          </section>

          <section className="layout-split">
            <div className="panel">
              <div className="panel-header">
                <span>
                  {apiKind === 'batting' ? 'Batting Sessions' : 'Pitching Sessions'}
                </span>
                <span style={{ color: 'var(--muted)', fontSize: '0.8rem' }}>
                  {sessions.length} result{sessions.length === 1 ? '' : 's'}
                </span>
              </div>

              {sessions.length === 0 ? (
                <div className="empty">
                  {loading
                    ? 'Fetching sessions...'
                    : 'No sessions matched your current filter.'}
                </div>
              ) : (
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Player / Title</th>
                        <th>{apiKind === 'batting' ? 'Swings' : 'Pitches'}</th>
                        <th>{apiKind === 'batting' ? 'Peak Barrel' : 'Peak Velo'}</th>
                        {apiKind === 'batting' && <th>Est. Exit Velo (Tee / 75)</th>}
                        <th>Last Updated</th>
                      </tr>
                    </thead>
                    <tbody>
                      {sessions.map((session) => {
                        const isSelected = session.uuid === selectedUuid;
                        const count = isBattingSession(session, apiKind)
                          ? session.swingCount
                          : (session as PitchingSession).pitchCount;
                        const peak = isBattingSession(session, apiKind)
                          ? session.maxBarrelSpeedMph
                          : (session as PitchingSession).maxVelocityMph;

                        return (
                          <tr
                            key={session.uuid}
                            className={isSelected ? 'selected' : ''}
                            onClick={() => setSelectedUuid(session.uuid)}
                          >
                            <td>
                              <div style={{ fontWeight: 600 }}>
                                {session.playerName || session.uuid.slice(0, 8)}
                              </div>
                              <div style={{ color: 'var(--muted)', fontSize: '0.78rem' }}>
                                {session.title || 'Untitled session'}
                              </div>
                            </td>
                            <td>{count ?? '—'}</td>
                            <td>{peak != null ? `${peak.toFixed(1)} mph` : '—'}</td>
                            {apiKind === 'batting' && (
                              <td style={{ color: '#c084fc' }}>
                                {peak != null
                                  ? `${calculateProjectedExitVelocity({
                                      barrelSpeedMph: peak,
                                      pitchSpeedMph: 0,
                                    }).toFixed(1)} / ${calculateProjectedExitVelocity({
                                      barrelSpeedMph: peak,
                                      pitchSpeedMph: 75,
                                    }).toFixed(1)} mph`
                                  : '—'}
                              </td>
                            )}
                            <td style={{ color: 'var(--muted)' }}>
                              {new Date(session.lastUpdated).toLocaleString()}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <aside className="panel">
              <div className="panel-header">
                <span>Session Details</span>
              </div>
              {selectedSession ? (
                <div className="detail-body">
                  <CopyIdButton label="Session UUID" value={selectedSession.uuid} />
                  <CopyIdButton label="User UUID" value={selectedSession.userUuid} />
                  {isBattingSession(selectedSession, apiKind) &&
                    selectedSession.maxBarrelSpeedMph != null && (
                      <div className="detail-kv">
                        <span>Est. Peak EV (Tee / 75 mph)</span>
                        <strong style={{ color: '#c084fc' }}>
                          {calculateProjectedExitVelocity({
                            barrelSpeedMph: selectedSession.maxBarrelSpeedMph,
                            pitchSpeedMph: 0,
                          }).toFixed(1)}{' '}
                          /{' '}
                          {calculateProjectedExitVelocity({
                            barrelSpeedMph: selectedSession.maxBarrelSpeedMph,
                            pitchSpeedMph: 75,
                          }).toFixed(1)}{' '}
                          mph
                        </strong>
                      </div>
                    )}
                  {selectedSession.notes && (
                    <div className="detail-kv">
                      <span>Notes</span>
                      <span>{selectedSession.notes}</span>
                    </div>
                  )}
                  <div>
                    <div
                      style={{
                        color: 'var(--muted)',
                        fontSize: '0.75rem',
                        textTransform: 'uppercase',
                        marginBottom: '0.4rem',
                      }}
                    >
                      Payload Preview
                    </div>
                    <pre className="code-block">
                      {JSON.stringify(selectedSession, null, 2)}
                    </pre>
                  </div>
                </div>
              ) : (
                <div className="empty">
                  Select a session to inspect its telemetry payload.
                </div>
              )}
            </aside>
          </section>
        </>
      )}
    </main>
  );
}
