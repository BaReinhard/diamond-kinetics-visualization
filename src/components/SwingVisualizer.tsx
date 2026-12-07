'use client';

import { ChangeEvent, MouseEvent, useEffect, useMemo, useState } from 'react';
import { buildSmoothAreaPath, buildSmoothSplinePath, Point2D } from '@/lib/dk/chart-math';
import { parseDkExportCsv, SwingRecord, toGoogleSheetCsvUrl } from '@/lib/dk/csv-export';
import {
  BAT_PROFILES,
  BatProfileKey,
  calculateProjectedExitVelocity,
} from '@/lib/dk/physics';
import { evaluateSessionComposite } from '@/lib/dk/scoring';
import {
  computeMetricRange,
  filterSwingsByColumn,
  getTopSwings,
  SwingColumnFilter,
  TopSwingMetric,
} from '@/lib/dk/stats';
import { computeProvisionalZoneGrid, ZoneMetricKey } from '@/lib/dk/zone-heatmap';
import { recommendDrills } from '@/lib/dk/drills';
import { BatSwing3DPanel } from './BatSwing3DPanel';
import { CopyIdButton } from './CopyIdButton';
import { RadialGauge } from './RadialGauge';
import { RangeStatCard } from './RangeStatCard';

interface ExportApiResponse {
  sourceFile: string;
  swings: SwingRecord[];
}

function formatNum(value: number | undefined | null, digits = 1, suffix = ''): string {
  if (value === undefined || value === null || Number.isNaN(value)) return '—';
  return `${value.toFixed(digits)}${suffix}`;
}

function speedColor(barrelSpeed: number | undefined, minSpeed: number, maxSpeed: number): string {
  if (barrelSpeed === undefined) return '#64748b';
  const span = Math.max(1, maxSpeed - minSpeed);
  const ratio = Math.min(1, Math.max(0, (barrelSpeed - minSpeed) / span));
  if (ratio >= 0.75) return '#34d399';
  if (ratio >= 0.45) return '#38bdf8';
  return '#fbbf24';
}

export function SwingVisualizer() {
  const [swings, setSwings] = useState<SwingRecord[]>([]);
  const [sourceLabel, setSourceLabel] = useState('data/sheet-export.csv');
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const [batProfile, setBatProfile] = useState<BatProfileKey>('bbcor');
  const [pitchSpeedMph, setPitchSpeedMph] = useState<number>(0);
  const [topMetric, setTopMetric] = useState<TopSwingMetric>('compositeScore');
  const [filterField, setFilterField] = useState<TopSwingMetric>('attackAngle');
  const [filterOp, setFilterOp] = useState<'>=' | '<='>('>=');
  const [filterValue, setFilterValue] = useState<string>('');
  const [zoneMetric, setZoneMetric] = useState<ZoneMetricKey>('maximumBarrelSpeed');
  const [showZoneGrid, setShowZoneGrid] = useState(true);
  const [selectedPlayer, setSelectedPlayer] = useState<string>('all');
  const [gsheetUrl, setGsheetUrl] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch('/api/dk/export-data', { cache: 'no-store' });
        if (res.ok) {
          const payload = (await res.json()) as ExportApiResponse;
          if (!cancelled) {
            setSwings(payload.swings);
            setSourceLabel(payload.sourceFile);
            setSelectedPlayer(firstPlayerOf(payload.swings));
            setSelectedIndex(payload.swings[payload.swings.length - 1]?.index ?? null);
          }
          return;
        }
      } catch {
        // Fall through to static CSV fallback (e.g. GitHub Pages)
      }

      try {
        const csvRes = await fetch('./data/sheet-export.csv', { cache: 'no-store' });
        if (!csvRes.ok) {
          throw new Error(`HTTP ${csvRes.status}`);
        }
        const text = await csvRes.text();
        const parsed = parseDkExportCsv(text);
        if (!cancelled) {
          setSwings(parsed.swings);
          setSourceLabel('data/sheet-export.csv (static)');
          setSelectedPlayer(firstPlayerOf(parsed.swings));
          setSelectedIndex(parsed.swings[parsed.swings.length - 1]?.index ?? null);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load export CSV');
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleFileUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setError(null);
    try {
      const text = await file.text();
      const parsed = parseDkExportCsv(text);
      if (parsed.swings.length === 0) {
        throw new Error('No Diamond Kinetics swing rows were found in that CSV.');
      }
      setSwings(parsed.swings);
      setSourceLabel(file.name);
      setSelectedPlayer(firstPlayerOf(parsed.swings));
      setSelectedIndex(parsed.swings[0]?.index ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not parse uploaded CSV.');
    }
  };

  const handleLoadGoogleSheet = async () => {
    const csvUrl = toGoogleSheetCsvUrl(gsheetUrl);
    if (!csvUrl) {
      setError('Please enter a valid Google Sheets URL (docs.google.com/spreadsheets/d/...).');
      return;
    }
    setError(null);
    setLoading(true);
    try {
      const res = await fetch(csvUrl, { cache: 'no-store' });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} — make sure the Google Sheet is shared as "Anyone with the link can view".`);
      }
      const text = await res.text();
      const parsed = parseDkExportCsv(text);
      if (parsed.swings.length === 0) {
        throw new Error('No Diamond Kinetics swing rows were found in that Google Sheet.');
      }
      setSwings(parsed.swings);
      setSourceLabel('Google Sheet');
      setSelectedPlayer(firstPlayerOf(parsed.swings));
      setSelectedIndex(parsed.swings[0]?.index ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load Google Sheet.');
    } finally {
      setLoading(false);
    }
  };

  const availablePlayers = useMemo(() => {
    const names = Array.from(new Set(swings.map((s) => s.playerName).filter(Boolean)));
    return names.sort();
  }, [swings]);

  const playerSwings = useMemo(() => {
    if (selectedPlayer === 'all') return swings;
    return swings.filter((s) => s.playerName === selectedPlayer);
  }, [swings, selectedPlayer]);

  const firstPlayerOf = (list: SwingRecord[]) => {
    const names = Array.from(new Set(list.map((s) => s.playerName).filter(Boolean))).sort();
    return names[0] ?? 'all';
  };

  const activeBat = BAT_PROFILES[batProfile];

  const { scored: enrichedSwings, bestSwing: compositeBestSwing, insights } = useMemo(() => {
    const withProjected = playerSwings.map((s) => ({
      ...s,
      projectedExitVelocity:
        s.maximumBarrelSpeed !== undefined
          ? calculateProjectedExitVelocity({
              barrelSpeedMph: s.maximumBarrelSpeed,
              pitchSpeedMph,
              collisionEfficiency: activeBat.collisionEfficiency,
            })
          : undefined,
    }));
    return evaluateSessionComposite(withProjected);
  }, [playerSwings, pitchSpeedMph, activeBat.collisionEfficiency]);

  const drillRecs = useMemo(() => recommendDrills(enrichedSwings), [enrichedSwings]);

  const stats = useMemo(() => {
    const barrel = computeMetricRange(enrichedSwings.map((s) => s.maximumBarrelSpeed));
    const dkExit = computeMetricRange(enrichedSwings.map((s) => s.potentialExitVelocity));
    const projExit = computeMetricRange(enrichedSwings.map((s) => s.projectedExitVelocity));
    const distance = computeMetricRange(enrichedSwings.map((s) => s.potentialDistance));
    const attack = computeMetricRange(enrichedSwings.map((s) => s.attackAngle));
    const trigger = computeMetricRange(enrichedSwings.map((s) => s.triggerToImpact));
    const hand = computeMetricRange(enrichedSwings.map((s) => s.maximumHandSpeed));
    const power = computeMetricRange(enrichedSwings.map((s) => s.appliedSwingPower));
    const vba = computeMetricRange(enrichedSwings.map((s) => s.verticalBatAngle));
    const zoneDist = computeMetricRange(enrichedSwings.map((s) => s.distanceInTheZone));
    const efficiency = computeMetricRange(enrichedSwings.map((s) => s.speedEfficiency));
    const momentum = computeMetricRange(enrichedSwings.map((s) => s.impactMomentum));

    const player = enrichedSwings[0]
      ? `${enrichedSwings[0].playerName} (${enrichedSwings[0].battingOrientation || 'Hitter'})`
      : '—';

    return {
      minSpeed: barrel.min ?? 30,
      maxSpeed: barrel.max ?? 70,
      peakExit: dkExit.max,
      peakProjectedExit: projExit.max,
      peakDist: distance.max,
      barrel,
      dkExit,
      projExit,
      distance,
      attack,
      trigger,
      hand,
      power,
      vba,
      zoneDist,
      efficiency,
      momentum,
      player,
      sessionUuid: enrichedSwings[0]?.sessionUuid ?? '',
      userUuid: enrichedSwings[0]?.userUuid ?? '',
    };
  }, [enrichedSwings]);

  const activeIndex = hoveredIndex ?? selectedIndex;
  const activeSwing = useMemo(
    () => enrichedSwings.find((s) => s.index === activeIndex) ?? null,
    [enrichedSwings, activeIndex]
  );
  const selectedSwing = useMemo(
    () => enrichedSwings.find((s) => s.index === selectedIndex) ?? null,
    [enrichedSwings, selectedIndex]
  );

  const activeColumnFilter: SwingColumnFilter | null = useMemo(() => {
    const trimmed = filterValue.trim();
    if (!trimmed) return null;
    const threshold = Number(trimmed);
    if (!Number.isFinite(threshold)) return null;
    return { field: filterField, operator: filterOp, threshold };
  }, [filterField, filterOp, filterValue]);

  const topTen = useMemo(() => {
    const matching = filterSwingsByColumn(enrichedSwings, activeColumnFilter);
    const rows = getTopSwings(matching, topMetric, 10);
    return {
      matchingCount: matching.length,
      rows,
      barrel: computeMetricRange(rows.map((s) => s.maximumBarrelSpeed)),
      dkExit: computeMetricRange(rows.map((s) => s.potentialExitVelocity)),
      projExit: computeMetricRange(rows.map((s) => s.projectedExitVelocity)),
      distance: computeMetricRange(rows.map((s) => s.potentialDistance)),
    };
  }, [enrichedSwings, topMetric, activeColumnFilter]);

  // Chart 1: Smooth Spline Area Progression
  const timelineGeometry = useMemo(() => {
    const w = 720;
    const h = 250;
    const pad = { top: 20, right: 20, bottom: 32, left: 42 };
    const innerW = w - pad.left - pad.right;
    const innerH = h - pad.top - pad.bottom;

    const yMin = 20;
    const ceiling = Math.max(stats.peakExit ?? 85, stats.peakProjectedExit ?? 85);
    const yMax = Math.max(95, Math.ceil(ceiling / 10) * 10);

    const xAt = (idx: number) =>
      enrichedSwings.length <= 1
        ? pad.left + innerW / 2
        : pad.left + (idx / (enrichedSwings.length - 1)) * innerW;

    const yAt = (val: number) =>
      pad.top + innerH - ((val - yMin) / Math.max(1, yMax - yMin)) * innerH;

    const barrelPts: Point2D[] = [];
    const dkExitPts: Point2D[] = [];
    const projExitPts: Point2D[] = [];

    enrichedSwings.forEach((s, i) => {
      const x = xAt(i);
      if (s.maximumBarrelSpeed !== undefined) {
        barrelPts.push({ x, y: yAt(s.maximumBarrelSpeed) });
      }
      if (s.potentialExitVelocity !== undefined) {
        dkExitPts.push({ x, y: yAt(s.potentialExitVelocity) });
      }
      if (s.projectedExitVelocity !== undefined) {
        projExitPts.push({ x, y: yAt(s.projectedExitVelocity) });
      }
    });

    const baselineY = pad.top + innerH;
    const yTicks = [20, 40, 60, 80, 100, 120].filter((t) => t <= yMax);

    return {
      w,
      h,
      pad,
      innerW,
      innerH,
      yTicks,
      xAt,
      yAt,
      barrelLine: buildSmoothSplinePath(barrelPts),
      barrelArea: buildSmoothAreaPath(barrelPts, baselineY),
      dkExitLine: buildSmoothSplinePath(dkExitPts),
      dkExitArea: buildSmoothAreaPath(dkExitPts, baselineY),
      projExitLine: buildSmoothSplinePath(projExitPts),
    };
  }, [enrichedSwings, stats.peakExit, stats.peakProjectedExit]);

  const handleTimelineMove = (event: MouseEvent<SVGSVGElement>) => {
    if (enrichedSwings.length === 0) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const relX = ((event.clientX - rect.left) / rect.width) * timelineGeometry.w;
    const clampedX = Math.max(
      timelineGeometry.pad.left,
      Math.min(timelineGeometry.w - timelineGeometry.pad.right, relX)
    );
    const ratio =
      (clampedX - timelineGeometry.pad.left) /
      Math.max(1, timelineGeometry.innerW);
    const idx = Math.round(ratio * (enrichedSwings.length - 1));
    const swing = enrichedSwings[idx];
    if (swing) {
      setHoveredIndex(swing.index);
    }
  };

  // Chart 2: Attack Angle vs Potential Distance Scatter + Launch Window
  const scatterGeometry = useMemo(() => {
    const w = 500;
    const h = 256;
    const pad = { top: 18, right: 18, bottom: 34, left: 44 };
    const innerW = w - pad.left - pad.right;
    const innerH = h - pad.top - pad.bottom;
    const xMin = -45;
    const xMax = 30;
    const yMin = 0;
    const yMax = Math.max(280, Math.ceil((stats.peakDist ?? 270) / 20) * 20);

    const xAt = (angle: number) =>
      pad.left + ((Math.min(xMax, Math.max(xMin, angle)) - xMin) / (xMax - xMin)) * innerW;
    const yAt = (dist: number) =>
      pad.top + innerH - ((Math.min(yMax, Math.max(yMin, dist)) - yMin) / (yMax - yMin)) * innerH;

    return { w, h, pad, innerW, innerH, xMin, xMax, yMin, yMax, xAt, yAt };
  }, [stats.peakDist]);

  // Chart 3: Impact Location Zone + Radial Heat Cloud
  const zoneGeometry = useMemo(() => {
    const w = 340;
    const h = 256;
    const pad = { top: 18, right: 18, bottom: 34, left: 42 };
    const innerW = w - pad.left - pad.right;
    const innerH = h - pad.top - pad.bottom;
    const xMin = -40;
    const xMax = 20;
    const zMin = -40;
    const zMax = 15;

    const xAt = (x: number) =>
      pad.left + ((Math.min(xMax, Math.max(xMin, x)) - xMin) / (xMax - xMin)) * innerW;
    const yAt = (z: number) =>
      pad.top + innerH - ((Math.min(zMax, Math.max(zMin, z)) - zMin) / (zMax - zMin)) * innerH;

    return { w, h, pad, innerW, innerH, xAt, yAt };
  }, []);

  const provisionalZoneGrid = useMemo(
    () =>
      computeProvisionalZoneGrid(enrichedSwings, zoneMetric, {
        xMin: -40,
        xMax: 20,
        zMin: -40,
        zMax: 15,
      }),
    [enrichedSwings, zoneMetric]
  );

  return (
    <div className="viz-stack">
      <div className="viz-header-bar">
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
          <div style={{ fontWeight: 700, fontSize: '1.05rem' }}>{stats.player}</div>
          <div style={{ color: 'var(--muted)', fontSize: '0.82rem' }}>
            Source: <code>{sourceLabel}</code> · {enrichedSwings.length} swings loaded
          </div>
          {(stats.sessionUuid || stats.userUuid) && (
            <div className="id-chip-row">
              {stats.sessionUuid && (
                <CopyIdButton label="Session ID" value={stats.sessionUuid} />
              )}
              {stats.userUuid && (
                <CopyIdButton label="User ID" value={stats.userUuid} />
              )}
            </div>
          )}
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center' }}>
          {availablePlayers.length > 0 && (
            <select
              aria-label="Select player"
              className="zone-select"
              value={selectedPlayer}
              onChange={(e) => {
                setSelectedPlayer(e.target.value);
                setSelectedIndex(null);
              }}
            >
              <option value="all">All Players ({availablePlayers.length})</option>
              {availablePlayers.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          )}
          <input
            type="url"
            placeholder="Paste public Google Sheet URL..."
            value={gsheetUrl}
            onChange={(e) => setGsheetUrl(e.target.value)}
            className="zone-select"
            style={{ minWidth: 210 }}
          />
          <button
            type="button"
            className="button secondary"
            onClick={() => void handleLoadGoogleSheet()}
          >
            Load Sheet
          </button>
          <label className="button secondary" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
            <span>Upload DK CSV</span>
            <input
              type="file"
              accept=".csv,text/csv"
              onChange={(e) => void handleFileUpload(e)}
              style={{ display: 'none' }}
            />
          </label>
        </div>
      </div>

      {/* Interactive Physics Projection Bar */}
      <section className="physics-bar" aria-label="Potential exit velocity calculator">
        <div className="physics-field">
          <label htmlFor="bat-profile">Bat Collision Profile</label>
          <select
            id="bat-profile"
            className="input"
            value={batProfile}
            onChange={(e) => setBatProfile(e.target.value as BatProfileKey)}
          >
            {Object.values(BAT_PROFILES).map((profile) => (
              <option key={profile.key} value={profile.key}>
                {profile.label}
              </option>
            ))}
          </select>
        </div>

        <div className="physics-field" style={{ flex: '2 1 280px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <label htmlFor="pitch-speed-slider">
              Simulated Pitch Speed (at plate): <strong>{pitchSpeedMph} mph</strong>
            </label>
            <div className="preset-row">
              {[
                { label: 'Tee', mph: 0 },
                { label: 'BP 55', mph: 55 },
                { label: 'Live 75', mph: 75 },
                { label: 'Gas 90', mph: 90 },
              ].map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  className={`preset-pill ${pitchSpeedMph === preset.mph ? 'active' : ''}`}
                  onClick={() => setPitchSpeedMph(preset.mph)}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>
          <input
            id="pitch-speed-slider"
            type="range"
            min={0}
            max={95}
            step={1}
            value={pitchSpeedMph}
            onChange={(e) => setPitchSpeedMph(Number(e.target.value))}
            className="range-slider"
          />
        </div>

        <div className="physics-formula">
          <div className="stat-label">Physics Projection</div>
          <div style={{ fontSize: '0.84rem', color: 'var(--text)', marginTop: '0.25rem' }}>
            <code>
              EV = {(1 + activeBat.collisionEfficiency).toFixed(2)}×Bat +{' '}
              {activeBat.collisionEfficiency.toFixed(2)}×Pitch
            </code>
          </div>
        </div>
      </section>

      {error && <div className="error-banner">{error}</div>}

      <section className="summary-grid" aria-label="CSV swing metrics summary">
        <div className="stat-card">
          <div className="stat-label">Swings</div>
          <div className="stat-value">{loading ? '…' : enrichedSwings.length}</div>
          <div className="stat-range">
            <span>Session sample</span>
          </div>
        </div>
        <RangeStatCard
          label="Barrel Speed"
          range={stats.barrel}
          unit="mph"
          accentColor="#38bdf8"
        />
        <RangeStatCard
          label="DK CSV Exit Velo"
          range={stats.dkExit}
          unit="mph"
          accentColor="#34d399"
        />
        <RangeStatCard
          label={`Projected EV (${pitchSpeedMph === 0 ? 'Tee' : `${pitchSpeedMph} mph`})`}
          range={stats.projExit}
          unit="mph"
          accentColor="#c084fc"
        />
        <RangeStatCard
          label="Potential Distance"
          range={stats.distance}
          unit="ft"
          digits={0}
        />
        <RangeStatCard
          label="Attack Angle"
          range={stats.attack}
          unit="°"
          digits={1}
        />
        <RangeStatCard
          label="Trigger to Impact"
          range={stats.trigger}
          unit="ms"
          digits={0}
        />
      </section>

      {compositeBestSwing && (
        <section className="panel panel-glow composite-hero" aria-label="Composite best swing and session insights">
          <div className="panel-header" style={{ flexWrap: 'wrap', gap: '0.75rem' }}>
            <div>
              <span>Composite Best Swing: Swing #{compositeBestSwing.index}</span>
              <span className="score-pill" style={{ marginLeft: '0.6rem' }}>
                {compositeBestSwing.compositeScore.toFixed(1)} / 100
              </span>
            </div>

            <button
              type="button"
              className="button"
              onClick={() => setSelectedIndex(compositeBestSwing.index)}
            >
              Inspect Best Swing #{compositeBestSwing.index}
            </button>
          </div>

          <div className="composite-body">
            <div className="composite-bars">
              {(
                [
                  {
                    label: 'Exit Velocity (35%)',
                    raw: formatNum(
                      compositeBestSwing.projectedExitVelocity ?? compositeBestSwing.potentialExitVelocity,
                      1,
                      ' mph'
                    ),
                    val: compositeBestSwing.compositeBreakdown.exitVelocity,
                    color: '#34d399',
                  },
                  {
                    label: 'Attack Angle +12° Window (25%)',
                    raw: formatNum(compositeBestSwing.attackAngle, 0, '°'),
                    val: compositeBestSwing.compositeBreakdown.attackAngle,
                    color: '#f472b6',
                  },
                  {
                    label: 'Distance (20%)',
                    raw: formatNum(compositeBestSwing.potentialDistance, 0, ' ft'),
                    val: compositeBestSwing.compositeBreakdown.distance,
                    color: '#38bdf8',
                  },
                  {
                    label: 'Trigger Quickness (10%)',
                    raw: formatNum(compositeBestSwing.triggerToImpact, 0, ' ms'),
                    val: compositeBestSwing.compositeBreakdown.triggerQuick,
                    color: '#c084fc',
                  },
                  {
                    label: 'Power & Efficiency (10%)',
                    raw: `${formatNum(compositeBestSwing.appliedSwingPower, 0, ' W')} · ${formatNum(compositeBestSwing.speedEfficiency, 0, '%')}`,
                    val: compositeBestSwing.compositeBreakdown.powerAndEfficiency,
                    color: '#fbbf24',
                  },
                ] as const
              ).map((item) => (
                <div key={item.label} className="breakdown-row">
                  <div className="breakdown-head">
                    <span>{item.label}</span>
                    <strong>
                      {item.raw} ({item.val}%)
                    </strong>
                  </div>
                  <div className="breakdown-track">
                    <div
                      className="breakdown-fill"
                      style={{ width: `${item.val}%`, background: item.color }}
                    />
                  </div>
                </div>
              ))}
            </div>

            {insights.length > 0 && (
              <div className="insights-grid">
                {insights.map((insight) => (
                  <div
                    key={insight.id}
                    className={`insight-card ${insight.severity === 'strength' ? 'insight-strength' : 'insight-opportunity'}`}
                  >
                    <div className="insight-title">{insight.title}</div>
                    <div className="insight-metric">{insight.metric}</div>
                    <div className="insight-detail">{insight.detail}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      {drillRecs.length > 0 && (
        <section className="panel panel-glow" aria-label="Recommended drills and exercises">
          <div className="panel-header">
            <span>Recommended Drills &amp; Exercises</span>
            <span style={{ color: 'var(--muted)', fontSize: '0.78rem' }}>
              Based on {enrichedSwings.length} swings
            </span>
          </div>
          <div className="insights-grid">
            {drillRecs.map((rec) => (
              <div key={rec.id} className="insight-card insight-opportunity">
                <div className="insight-title">{rec.focusArea}</div>
                <div className="insight-metric">
                  Observed: <strong>{rec.observed}</strong> · Target: <strong>{rec.target}</strong>
                </div>
                <div className="insight-detail" style={{ marginBottom: '0.45rem' }}>
                  {rec.whyItMatters}
                </div>
                <div style={{ fontSize: '0.74rem', fontWeight: 700, color: 'var(--accent)', marginBottom: '0.2rem' }}>
                  Hitting Drills
                </div>
                <ul style={{ margin: '0 0 0.5rem', paddingLeft: '1.1rem', fontSize: '0.78rem', color: 'var(--text)' }}>
                  {rec.drills.map((d) => (
                    <li key={d} style={{ marginBottom: '0.25rem' }}>{d}</li>
                  ))}
                </ul>
                <div style={{ fontSize: '0.74rem', fontWeight: 700, color: 'var(--success)', marginBottom: '0.2rem' }}>
                  Strength &amp; Mobility Exercises
                </div>
                <ul style={{ margin: 0, paddingLeft: '1.1rem', fontSize: '0.78rem', color: 'var(--text)' }}>
                  {rec.exercises.map((ex) => (
                    <li key={ex} style={{ marginBottom: '0.25rem' }}>{ex}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Chart 1: Smooth Spline Telemetry Chart */}
      <section className="panel panel-glow">
        <div className="panel-header">
          <span>Swing Telemetry Progression &amp; Exit Velocity Projection</span>
          <div className="legend">
            <span className="legend-item">
              <i style={{ background: '#38bdf8' }} /> Barrel Speed
            </span>
            <span className="legend-item">
              <i style={{ background: '#34d399' }} /> DK CSV Exit Velo
            </span>
            <span className="legend-item">
              <i style={{ background: '#c084fc' }} /> Projected EV ({pitchSpeedMph} mph)
            </span>
          </div>
        </div>

        <div className="chart-wrap" style={{ position: 'relative' }}>
          {activeSwing && (
            <div className="chart-hud">
              <strong>Swing #{activeSwing.index}</strong>
              <span style={{ color: '#38bdf8' }}>
                Barrel {formatNum(activeSwing.maximumBarrelSpeed, 1, ' mph')}
              </span>
              <span style={{ color: '#34d399' }}>
                DK EV {formatNum(activeSwing.potentialExitVelocity, 1, ' mph')}
              </span>
              <span style={{ color: '#c084fc' }}>
                Proj EV {formatNum(activeSwing.projectedExitVelocity, 1, ' mph')}
              </span>
              <span style={{ color: 'var(--muted)' }}>
                Attack {formatNum(activeSwing.attackAngle, 0, '°')}
              </span>
            </div>
          )}

          <svg
            viewBox={`0 0 ${timelineGeometry.w} ${timelineGeometry.h}`}
            className="chart-svg"
            role="img"
            aria-label="Smooth telemetry progression chart"
            onMouseMove={handleTimelineMove}
            onMouseLeave={() => setHoveredIndex(null)}
            onClick={() => {
              if (hoveredIndex !== null) {
                setSelectedIndex(hoveredIndex);
              }
            }}
          >
            <defs>
              <linearGradient id="grad-dk-exit" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#34d399" stopOpacity="0.34" />
                <stop offset="100%" stopColor="#34d399" stopOpacity="0.01" />
              </linearGradient>
              <linearGradient id="grad-barrel" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.34" />
                <stop offset="100%" stopColor="#38bdf8" stopOpacity="0.01" />
              </linearGradient>
              <filter id="neon-glow" x="-10%" y="-20%" width="120%" height="140%">
                <feGaussianBlur stdDeviation="2.2" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>

            {timelineGeometry.yTicks.map((tick) => {
              const y = timelineGeometry.yAt(tick);
              return (
                <g key={tick}>
                  <line
                    x1={timelineGeometry.pad.left}
                    x2={timelineGeometry.w - timelineGeometry.pad.right}
                    y1={y}
                    y2={y}
                    stroke="#22304b"
                    strokeDasharray="3 4"
                  />
                  <text
                    x={timelineGeometry.pad.left - 8}
                    y={y + 4}
                    textAnchor="end"
                    className="chart-axis-text"
                  >
                    {tick}
                  </text>
                </g>
              );
            })}

            {timelineGeometry.dkExitArea && (
              <path d={timelineGeometry.dkExitArea} fill="url(#grad-dk-exit)" />
            )}
            {timelineGeometry.barrelArea && (
              <path d={timelineGeometry.barrelArea} fill="url(#grad-barrel)" />
            )}

            {timelineGeometry.dkExitLine && (
              <path
                d={timelineGeometry.dkExitLine}
                fill="none"
                stroke="#34d399"
                strokeWidth="2.2"
                filter="url(#neon-glow)"
              />
            )}
            {timelineGeometry.barrelLine && (
              <path
                d={timelineGeometry.barrelLine}
                fill="none"
                stroke="#38bdf8"
                strokeWidth="2.2"
                filter="url(#neon-glow)"
              />
            )}
            {timelineGeometry.projExitLine && (
              <path
                d={timelineGeometry.projExitLine}
                fill="none"
                stroke="#c084fc"
                strokeWidth="2"
                strokeDasharray="6 4"
              />
            )}

            {activeSwing && (
              <g>
                {(() => {
                  const idx = enrichedSwings.findIndex((s) => s.index === activeSwing.index);
                  if (idx < 0) return null;
                  const cx = timelineGeometry.xAt(idx);
                  return (
                    <>
                      <line
                        x1={cx}
                        x2={cx}
                        y1={timelineGeometry.pad.top}
                        y2={timelineGeometry.h - timelineGeometry.pad.bottom}
                        stroke="rgba(226, 232, 240, 0.35)"
                        strokeDasharray="3 3"
                      />
                      {activeSwing.maximumBarrelSpeed !== undefined && (
                        <circle
                          cx={cx}
                          cy={timelineGeometry.yAt(activeSwing.maximumBarrelSpeed)}
                          r={5.5}
                          fill="#38bdf8"
                          stroke="#ffffff"
                          strokeWidth={2}
                        />
                      )}
                      {activeSwing.potentialExitVelocity !== undefined && (
                        <circle
                          cx={cx}
                          cy={timelineGeometry.yAt(activeSwing.potentialExitVelocity)}
                          r={5.5}
                          fill="#34d399"
                          stroke="#ffffff"
                          strokeWidth={2}
                        />
                      )}
                      {activeSwing.projectedExitVelocity !== undefined && (
                        <circle
                          cx={cx}
                          cy={timelineGeometry.yAt(activeSwing.projectedExitVelocity)}
                          r={5.5}
                          fill="#c084fc"
                          stroke="#ffffff"
                          strokeWidth={2}
                        />
                      )}
                    </>
                  );
                })()}
              </g>
            )}

            <text
              x={timelineGeometry.w / 2}
              y={timelineGeometry.h - 8}
              textAnchor="middle"
              className="chart-axis-text"
            >
              Swing Sequence (#1 – #{enrichedSwings.length}) · Hover to scrub, click to lock swing
            </text>
          </svg>
        </div>
      </section>

      <section className="viz-two-col">
        {/* Chart 2: Optimal Launch Window Scatter */}
        <div className="panel panel-glow">
          <div className="panel-header">
            <span>Launch Window: Attack Angle vs. Potential Distance</span>
            <span style={{ color: 'var(--muted)', fontSize: '0.78rem' }}>
              Size = Power · Color = Barrel
            </span>
          </div>
          <div className="chart-wrap">
            <svg
              viewBox={`0 0 ${scatterGeometry.w} ${scatterGeometry.h}`}
              className="chart-svg"
              role="img"
              aria-label="Attack angle versus potential distance scatter plot"
            >
              <defs>
                <linearGradient id="sweet-spot-band" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#34d399" stopOpacity="0.22" />
                  <stop offset="100%" stopColor="#34d399" stopOpacity="0.03" />
                </linearGradient>
              </defs>

              {/* Highlighted Optimal Launch Angle Band (+8° to +22°) */}
              <rect
                x={scatterGeometry.xAt(8)}
                y={scatterGeometry.pad.top}
                width={scatterGeometry.xAt(22) - scatterGeometry.xAt(8)}
                height={scatterGeometry.innerH}
                fill="url(#sweet-spot-band)"
              />
              <text
                x={(scatterGeometry.xAt(8) + scatterGeometry.xAt(22)) / 2}
                y={scatterGeometry.pad.top + 13}
                textAnchor="middle"
                style={{ fill: '#34d399', fontSize: '10px', fontWeight: 600 }}
              >
                Optimal 8°–22°
              </text>

              {[50, 100, 150, 200, 250].map((dist) => {
                const y = scatterGeometry.yAt(dist);
                return (
                  <g key={dist}>
                    <line
                      x1={scatterGeometry.pad.left}
                      x2={scatterGeometry.w - scatterGeometry.pad.right}
                      y1={y}
                      y2={y}
                      stroke="#22304b"
                      strokeDasharray="3 4"
                    />
                    <text
                      x={scatterGeometry.pad.left - 8}
                      y={y + 4}
                      textAnchor="end"
                      className="chart-axis-text"
                    >
                      {dist}
                    </text>
                  </g>
                );
              })}

              <line
                x1={scatterGeometry.xAt(0)}
                x2={scatterGeometry.xAt(0)}
                y1={scatterGeometry.pad.top}
                y2={scatterGeometry.h - scatterGeometry.pad.bottom}
                stroke="#475569"
                strokeDasharray="4 4"
              />

              {enrichedSwings.map((swing) => {
                if (
                  swing.attackAngle === undefined ||
                  swing.potentialDistance === undefined
                ) {
                  return null;
                }
                const cx = scatterGeometry.xAt(swing.attackAngle);
                const cy = scatterGeometry.yAt(swing.potentialDistance);
                const powerNorm = Math.min(
                  1,
                  Math.max(0, ((swing.appliedSwingPower ?? 500) - 200) / 1000)
                );
                const r = 3.5 + powerNorm * 4.5;
                const isActive = swing.index === activeIndex;
                const color = speedColor(
                  swing.maximumBarrelSpeed,
                  stats.minSpeed,
                  stats.maxSpeed
                );

                return (
                  <g
                    key={swing.swingUuid || swing.index}
                    style={{ cursor: 'pointer' }}
                    onMouseEnter={() => setHoveredIndex(swing.index)}
                    onMouseLeave={() => setHoveredIndex(null)}
                    onClick={() => setSelectedIndex(swing.index)}
                  >
                    {isActive && (
                      <circle
                        cx={cx}
                        cy={cy}
                        r={r + 5}
                        fill="none"
                        stroke="#ffffff"
                        strokeOpacity={0.7}
                        strokeWidth={1.5}
                      />
                    )}
                    <circle
                      cx={cx}
                      cy={cy}
                      r={r}
                      fill={color}
                      fillOpacity={isActive ? 1 : 0.78}
                      stroke={isActive ? '#ffffff' : '#0b101b'}
                      strokeWidth={isActive ? 2 : 0.8}
                    >
                      <title>
                        {`Swing #${swing.index}: Attack ${swing.attackAngle}°, Dist ${formatNum(
                          swing.potentialDistance,
                          0,
                          ' ft'
                        )}, Barrel ${formatNum(swing.maximumBarrelSpeed, 1, ' mph')}`}
                      </title>
                    </circle>
                  </g>
                );
              })}

              <text
                x={scatterGeometry.w / 2}
                y={scatterGeometry.h - 8}
                textAnchor="middle"
                className="chart-axis-text"
              >
                Attack Angle (°)
              </text>
            </svg>
          </div>
        </div>

        {/* Chart 3: Contact Zone & Radial Heatmap */}
        <div className="panel panel-glow">
          <div className="panel-header" style={{ flexWrap: 'wrap', gap: '0.5rem' }}>
            <span>Impact Density Heatmap (Barrel Slot X vs. Z)</span>
            <div className="zone-grid-controls">
              <select
                aria-label="Zone heatmap metric"
                value={zoneMetric}
                onChange={(e) => setZoneMetric(e.target.value as ZoneMetricKey)}
                className="zone-select"
              >
                <option value="maximumBarrelSpeed">Barrel Speed (mph)</option>
                <option value="potentialExitVelocity">DK CSV Exit Velo (mph)</option>
                <option value="attackAngle">Attack Angle (deg)</option>
                <option value="appliedSwingPower">Swing Power (W)</option>
              </select>
              <label className="zone-toggle">
                <input
                  type="checkbox"
                  checked={showZoneGrid}
                  onChange={(e) => setShowZoneGrid(e.target.checked)}
                />
                3×3 Zone Grid
              </label>
            </div>
          </div>
          <div className="zone-unverified-note">
            Provisional / Uncalibrated Zones · {enrichedSwings[0]?.battingOrientation || 'Hitter'} perspective
          </div>
          <div className="chart-wrap">
            <svg
              viewBox={`0 0 ${zoneGeometry.w} ${zoneGeometry.h}`}
              className="chart-svg"
              role="img"
              aria-label="Barrel slot impact location heatmap"
            >
              <defs>
                <radialGradient id="heat-high" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor="#34d399" stopOpacity="0.32" />
                  <stop offset="100%" stopColor="#34d399" stopOpacity="0" />
                </radialGradient>
                <radialGradient id="heat-mid" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.24" />
                  <stop offset="100%" stopColor="#38bdf8" stopOpacity="0" />
                </radialGradient>
              </defs>

              {/* Target Concentric Rings centered around typical contact pocket */}
              {[18, 36, 56].map((radius) => (
                <circle
                  key={radius}
                  cx={zoneGeometry.xAt(-12)}
                  cy={zoneGeometry.yAt(-14)}
                  r={radius}
                  fill="none"
                  stroke="#1f2e49"
                  strokeDasharray="3 3"
                />
              ))}

              {/* Provisional 3x3 Zone Heatmap Grid */}
              {showZoneGrid &&
                provisionalZoneGrid.cells.map((cell) => {
                  const rx = zoneGeometry.xAt(cell.xMin);
                  const ry = zoneGeometry.yAt(cell.zMax);
                  const rw = zoneGeometry.xAt(cell.xMax) - rx;
                  const rh = zoneGeometry.yAt(cell.zMin) - ry;
                  const fill =
                    cell.count === 0
                      ? 'rgba(15, 23, 42, 0.25)'
                      : cell.intensity >= 0.75
                        ? `rgba(248, 113, 113, ${0.18 + cell.intensity * 0.28})`
                        : cell.intensity >= 0.45
                          ? `rgba(251, 191, 36, ${0.16 + cell.intensity * 0.25})`
                          : 'rgba(56, 189, 248, 0.18)';
                  return (
                    <g key={`zcell-${cell.row}-${cell.col}`}>
                      <rect
                        x={rx}
                        y={ry}
                        width={rw}
                        height={rh}
                        fill={fill}
                        stroke="#273552"
                        strokeWidth={0.9}
                      />
                      <text
                        x={rx + rw / 2}
                        y={ry + rh / 2 - 2}
                        textAnchor="middle"
                        fill="#eef3fb"
                        fontSize="10"
                        fontWeight="700"
                      >
                        {cell.mean !== undefined ? cell.mean.toFixed(1) : '—'}
                      </text>
                      <text
                        x={rx + rw / 2}
                        y={ry + rh / 2 + 10}
                        textAnchor="middle"
                        fill="#93a4c3"
                        fontSize="8"
                      >
                        n={cell.count}
                      </text>
                    </g>
                  );
                })}

              <line
                x1={zoneGeometry.xAt(0)}
                x2={zoneGeometry.xAt(0)}
                y1={zoneGeometry.pad.top}
                y2={zoneGeometry.h - zoneGeometry.pad.bottom}
                stroke="#334155"
              />
              <line
                x1={zoneGeometry.pad.left}
                x2={zoneGeometry.w - zoneGeometry.pad.right}
                y1={zoneGeometry.yAt(0)}
                y2={zoneGeometry.yAt(0)}
                stroke="#334155"
              />

              {/* Soft Radial Heat Blobs */}
              {enrichedSwings.map((swing) => {
                if (
                  swing.impactLocationX === undefined ||
                  swing.impactLocationZ === undefined
                ) {
                  return null;
                }
                const cx = zoneGeometry.xAt(swing.impactLocationX);
                const cy = zoneGeometry.yAt(swing.impactLocationZ);
                const isFast = (swing.maximumBarrelSpeed ?? 0) >= 58;
                return (
                  <circle
                    key={`heat-${swing.swingUuid || swing.index}`}
                    cx={cx}
                    cy={cy}
                    r={18}
                    fill={isFast ? 'url(#heat-high)' : 'url(#heat-mid)'}
                    style={{ pointerEvents: 'none' }}
                  />
                );
              })}

              {/* Crisp Interactive Contact Points */}
              {enrichedSwings.map((swing) => {
                if (
                  swing.impactLocationX === undefined ||
                  swing.impactLocationZ === undefined
                ) {
                  return null;
                }
                const cx = zoneGeometry.xAt(swing.impactLocationX);
                const cy = zoneGeometry.yAt(swing.impactLocationZ);
                const isActive = swing.index === activeIndex;
                return (
                  <circle
                    key={swing.swingUuid || swing.index}
                    cx={cx}
                    cy={cy}
                    r={isActive ? 6 : 3.2}
                    fill={speedColor(
                      swing.maximumBarrelSpeed,
                      stats.minSpeed,
                      stats.maxSpeed
                    )}
                    fillOpacity={isActive ? 1 : 0.85}
                    stroke={isActive ? '#ffffff' : '#0b101b'}
                    strokeWidth={isActive ? 2 : 0.7}
                    style={{ cursor: 'pointer' }}
                    onMouseEnter={() => setHoveredIndex(swing.index)}
                    onMouseLeave={() => setHoveredIndex(null)}
                    onClick={() => setSelectedIndex(swing.index)}
                  >
                    <title>
                      {`Swing #${swing.index}: X=${formatNum(
                        swing.impactLocationX,
                        1
                      )}, Z=${formatNum(swing.impactLocationZ, 1)}`}
                    </title>
                  </circle>
                );
              })}

              <text
                x={zoneGeometry.w / 2}
                y={zoneGeometry.h - 8}
                textAnchor="middle"
                className="chart-axis-text"
              >
                Impact X (in) vs. Z (in)
              </text>
            </svg>
          </div>
        </div>
      </section>

      {selectedSwing && (
        <section className="panel panel-glow" aria-label="Selected swing telemetry">
          <div className="panel-header">
            <span>
              Selected Swing #{selectedSwing.index} · {selectedSwing.swingCreatedDateTime}
            </span>
            {selectedSwing.swingUuid && (
              <CopyIdButton label="Swing ID" value={selectedSwing.swingUuid} />
            )}
          </div>

          <div className="gauge-grid">
            <RadialGauge
              label="Barrel Speed"
              value={selectedSwing.maximumBarrelSpeed}
              max={85}
              unit="mph"
              color="#38bdf8"
              sessionRange={stats.barrel}
            />
            <RadialGauge
              label="DK CSV Exit Velo"
              value={selectedSwing.potentialExitVelocity}
              max={110}
              unit="mph"
              color="#34d399"
              sessionRange={stats.dkExit}
            />
            <RadialGauge
              label={`Proj EV (${pitchSpeedMph} mph)`}
              value={selectedSwing.projectedExitVelocity}
              max={115}
              unit="mph"
              color="#c084fc"
              sessionRange={stats.projExit}
            />
            <RadialGauge
              label="Hand Speed"
              value={selectedSwing.maximumHandSpeed}
              max={30}
              unit="mph"
              color="#60a5fa"
              sessionRange={stats.hand}
            />
            <RadialGauge
              label="Swing Power"
              value={selectedSwing.appliedSwingPower}
              max={1300}
              unit="W"
              color="#fbbf24"
              digits={0}
              sessionRange={stats.power}
            />
            <RadialGauge
              label="Attack Angle"
              value={selectedSwing.attackAngle}
              max={35}
              unit="deg"
              color="#f472b6"
              digits={0}
              allowNegative
              sessionRange={stats.attack}
            />
          </div>

          <BatSwing3DPanel
            swing={selectedSwing}
            swings={enrichedSwings}
            onSelectSwingIndex={setSelectedIndex}
            projectedExitVelocity={selectedSwing.projectedExitVelocity}
          />

          <div className="swing-kv-grid">
            <div className="detail-kv">
              <span>Potential Distance (Min / Avg / Max)</span>
              <strong>
                {formatNum(selectedSwing.potentialDistance, 0, ' ft')}{' '}
                <small className="kv-range">
                  ({formatNum(stats.distance.min, 0)} / {formatNum(stats.distance.avg, 0)} /{' '}
                  {formatNum(stats.distance.max, 0)})
                </small>
              </strong>
            </div>
            <div className="detail-kv">
              <span>Vertical Bat Angle (Min / Avg / Max)</span>
              <strong>
                {formatNum(selectedSwing.verticalBatAngle, 1, '°')}{' '}
                <small className="kv-range">
                  ({formatNum(stats.vba.min, 1)} / {formatNum(stats.vba.avg, 1)} /{' '}
                  {formatNum(stats.vba.max, 1)})
                </small>
              </strong>
            </div>
            <div className="detail-kv">
              <span>Trigger to Impact (Min / Avg / Max)</span>
              <strong>
                {formatNum(selectedSwing.triggerToImpact, 0, ' ms')}{' '}
                <small className="kv-range">
                  ({formatNum(stats.trigger.min, 0)} / {formatNum(stats.trigger.avg, 0)} /{' '}
                  {formatNum(stats.trigger.max, 0)})
                </small>
              </strong>
            </div>
            <div className="detail-kv">
              <span>Distance In Zone (Min / Avg / Max)</span>
              <strong>
                {formatNum(selectedSwing.distanceInTheZone, 1, ' in')}{' '}
                <small className="kv-range">
                  ({formatNum(stats.zoneDist.min, 0)} / {formatNum(stats.zoneDist.avg, 1)} /{' '}
                  {formatNum(stats.zoneDist.max, 0)})
                </small>
              </strong>
            </div>
            <div className="detail-kv">
              <span>Speed Efficiency (Min / Avg / Max)</span>
              <strong>
                {formatNum(selectedSwing.speedEfficiency, 0, '%')}{' '}
                <small className="kv-range">
                  ({formatNum(stats.efficiency.min, 0)} / {formatNum(stats.efficiency.avg, 0)} /{' '}
                  {formatNum(stats.efficiency.max, 0)})
                </small>
              </strong>
            </div>
            <div className="detail-kv">
              <span>Impact Momentum (Min / Avg / Max)</span>
              <strong>
                {formatNum(selectedSwing.impactMomentum, 0)}{' '}
                <small className="kv-range">
                  ({formatNum(stats.momentum.min, 0)} / {formatNum(stats.momentum.avg, 1)} /{' '}
                  {formatNum(stats.momentum.max, 0)})
                </small>
              </strong>
            </div>
          </div>
        </section>
      )}

      {enrichedSwings.length > 0 && (
        <section className="panel panel-glow" aria-label="Top 10 swings summary">
          <div className="panel-header" style={{ flexWrap: 'wrap', gap: '0.75rem' }}>
            <div>
              <span>Top 10 Swings Summary</span>
              <span style={{ color: 'var(--muted)', fontSize: '0.8rem', marginLeft: '0.6rem' }}>
                Showing {topTen.rows.length} of {topTen.matchingCount} matching swings
                {activeColumnFilter ? ` (${enrichedSwings.length} total)` : ''}
              </span>
            </div>

            <div className="preset-row" role="group" aria-label="Rank top 10 swings by">
              {(
                [
                  { key: 'compositeScore', label: 'Composite' },
                  { key: 'potentialExitVelocity', label: 'DK Exit Velo' },
                  { key: 'projectedExitVelocity', label: 'Proj EV' },
                  { key: 'maximumBarrelSpeed', label: 'Barrel Speed' },
                  { key: 'potentialDistance', label: 'Distance' },
                  { key: 'attackAngle', label: 'Attack' },
                  { key: 'appliedSwingPower', label: 'Power' },
                ] as const
              ).map((option) => (
                <button
                  key={option.key}
                  type="button"
                  className={`preset-pill ${topMetric === option.key ? 'active' : ''}`}
                  onClick={() => setTopMetric(option.key)}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>

          <div className="top10-filter-bar" aria-label="Filter top 10 swings by column">
            <label htmlFor="top10-filter-col" className="top10-filter-label">
              Filter Column
            </label>
            <select
              id="top10-filter-col"
              className="input top10-select"
              value={filterField}
              onChange={(e) => setFilterField(e.target.value as TopSwingMetric)}
            >
              <option value="compositeScore">Composite Score (0–100)</option>
              <option value="attackAngle">Attack Angle (°)</option>
              <option value="maximumBarrelSpeed">Barrel Speed (mph)</option>
              <option value="potentialExitVelocity">DK Exit Velo (mph)</option>
              <option value="projectedExitVelocity">Projected EV (mph)</option>
              <option value="potentialDistance">Distance (ft)</option>
              <option value="appliedSwingPower">Swing Power (W)</option>
              <option value="triggerToImpact">Trigger to Impact (ms)</option>
              <option value="speedEfficiency">Speed Efficiency (%)</option>
            </select>

            <select
              aria-label="Filter comparison operator"
              className="input top10-op"
              value={filterOp}
              onChange={(e) => setFilterOp(e.target.value as '>=' | '<=')}
            >
              <option value=">=">&ge; (at least)</option>
              <option value="<=">&le; (at most)</option>
            </select>

            <input
              aria-label="Filter threshold value"
              type="number"
              step="any"
              className="input top10-threshold"
              placeholder="e.g. 5"
              value={filterValue}
              onChange={(e) => setFilterValue(e.target.value)}
            />

            {filterValue.trim() && (
              <button
                type="button"
                className="button secondary"
                onClick={() => setFilterValue('')}
              >
                Clear Filter
              </button>
            )}
          </div>

          <div className="top10-summary-grid">
            <RangeStatCard
              label="Top 10 Barrel Speed"
              range={topTen.barrel}
              unit="mph"
              accentColor="#38bdf8"
            />
            <RangeStatCard
              label="Top 10 DK Exit Velo"
              range={topTen.dkExit}
              unit="mph"
              accentColor="#34d399"
            />
            <RangeStatCard
              label={`Top 10 Proj EV (${pitchSpeedMph === 0 ? 'Tee' : `${pitchSpeedMph} mph`})`}
              range={topTen.projExit}
              unit="mph"
              accentColor="#c084fc"
            />
            <RangeStatCard
              label="Top 10 Distance"
              range={topTen.distance}
              unit="ft"
              digits={0}
            />
          </div>

          {topTen.rows.length === 0 ? (
            <div className="empty">
              No swings match the current column filter. Try adjusting or clearing the threshold.
            </div>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Rank</th>
                    <th>Swing #</th>
                    {(
                      [
                        { key: 'compositeScore', label: 'Score' },
                        { key: 'maximumBarrelSpeed', label: 'Barrel' },
                        { key: 'potentialExitVelocity', label: 'DK Exit Velo' },
                        { key: 'projectedExitVelocity', label: 'Proj EV' },
                        { key: 'potentialDistance', label: 'Distance' },
                        { key: 'attackAngle', label: 'Attack' },
                        { key: 'appliedSwingPower', label: 'Power' },
                      ] as const
                    ).map((col) => (
                      <th key={col.key}>
                        <button
                          type="button"
                          className={`th-sort ${topMetric === col.key ? 'active' : ''}`}
                          onClick={() => setTopMetric(col.key)}
                        >
                          {col.label}
                          {topMetric === col.key ? ' ▼' : ''}
                        </button>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {topTen.rows.map((swing, idx) => {
                    const isSelected = swing.index === selectedIndex;
                    return (
                      <tr
                        key={swing.swingUuid || swing.index}
                        className={isSelected ? 'selected' : ''}
                        onClick={() => setSelectedIndex(swing.index)}
                      >
                        <td>
                          <strong>#{idx + 1}</strong>
                        </td>
                        <td>
                          <div style={{ fontWeight: 600 }}>Swing #{swing.index}</div>
                          <div style={{ color: 'var(--muted)', fontSize: '0.75rem' }}>
                            {swing.swingCreatedDateTime}
                          </div>
                        </td>
                        <td>
                          <span className="score-pill">{swing.compositeScore.toFixed(1)}</span>
                        </td>
                        <td style={{ color: '#38bdf8', fontWeight: 600 }}>
                          {formatNum(swing.maximumBarrelSpeed, 1, ' mph')}
                        </td>
                        <td style={{ color: '#34d399', fontWeight: 600 }}>
                          {formatNum(swing.potentialExitVelocity, 1, ' mph')}
                        </td>
                        <td style={{ color: '#c084fc', fontWeight: 600 }}>
                          {formatNum(swing.projectedExitVelocity, 1, ' mph')}
                        </td>
                        <td>{formatNum(swing.potentialDistance, 0, ' ft')}</td>
                        <td>{formatNum(swing.attackAngle, 0, '°')}</td>
                        <td>{formatNum(swing.appliedSwingPower, 0, ' W')}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

    </div>
  );
}
