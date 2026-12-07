'use client';

import { ChangeEvent, useEffect, useMemo, useState } from 'react';
import { buildSmoothSplinePath, Point2D } from '@/lib/dk/chart-math';
import { parseDkExportCsv, SwingRecord, toGoogleSheetCsvUrl } from '@/lib/dk/csv-export';
import { computeMetricRange, getTopSwings } from '@/lib/dk/stats';
import { computeProvisionalZoneGrid } from '@/lib/dk/zone-heatmap';
import { BatSwing3DPanel } from './BatSwing3DPanel';

function fmt(val: number | null | undefined, digits = 1, suffix = ''): string {
  if (val === undefined || val === null || Number.isNaN(val)) return '—';
  return `${val.toFixed(digits)}${suffix}`;
}

export function PlayerComparisonView() {
  const [swingsAAll, setSwingsAAll] = useState<SwingRecord[]>([]);
  const [swingsBAll, setSwingsBAll] = useState<SwingRecord[]>([]);
  const [playerA, setPlayerA] = useState<string>('__first_half__');
  const [playerB, setPlayerB] = useState<string>('__second_half__');
  const [gsheetUrlA, setGsheetUrlA] = useState('');
  const [gsheetUrlB, setGsheetUrlB] = useState('');
  const [selIdxA, setSelIdxA] = useState<number | null>(null);
  const [selIdxB, setSelIdxB] = useState<number | null>(null);
  const [hoveredPos, setHoveredPos] = useState<number | null>(null);
  const [topSortKey, setTopSortKey] = useState<
    'index' | 'maximumBarrelSpeed' | 'potentialExitVelocity' | 'attackAngle' | 'potentialDistance'
  >('maximumBarrelSpeed');
  const [topSortDir, setTopSortDir] = useState<'desc' | 'asc'>('desc');
  const [error, setError] = useState<string | null>(null);

  const toggleTopSort = (
    key: 'index' | 'maximumBarrelSpeed' | 'potentialExitVelocity' | 'attackAngle' | 'potentialDistance'
  ) => {
    if (topSortKey === key) {
      setTopSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    } else {
      setTopSortKey(key);
      setTopSortDir('desc');
    }
  };

  const sortTop10 = (list: SwingRecord[]) => {
    return [...list]
      .sort((a, b) => {
        const va = (a[topSortKey] ?? -Infinity) as number;
        const vb = (b[topSortKey] ?? -Infinity) as number;
        return topSortDir === 'desc' ? vb - va : va - vb;
      })
      .slice(0, 10);
  };

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const res = await fetch('/api/dk/export-data', { cache: 'no-store' });
        if (res.ok) {
          const payload = (await res.json()) as { swings: SwingRecord[] };
          if (!cancelled) {
            setSwingsAAll(payload.swings);
            setSwingsBAll(payload.swings);
          }
          return;
        }
      } catch {
        // Fall through to static CSV
      }
      try {
        const csvRes = await fetch('./data/sheet-export.csv', { cache: 'no-store' });
        if (csvRes.ok) {
          const parsed = parseDkExportCsv(await csvRes.text());
          if (!cancelled) {
            setSwingsAAll(parsed.swings);
            setSwingsBAll(parsed.swings);
          }
        }
      } catch {
        // Ignore
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  const playersA = useMemo(
    () => Array.from(new Set(swingsAAll.map((s) => s.playerName).filter(Boolean))).sort(),
    [swingsAAll]
  );
  const playersB = useMemo(
    () => Array.from(new Set(swingsBAll.map((s) => s.playerName).filter(Boolean))).sort(),
    [swingsBAll]
  );

  const handleUpload = async (side: 'A' | 'B', e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    try {
      const parsed = parseDkExportCsv(await file.text());
      if (parsed.swings.length === 0) throw new Error('No swings found in CSV.');
      const names = Array.from(new Set(parsed.swings.map((s) => s.playerName).filter(Boolean))).sort();
      if (side === 'A') {
        setSwingsAAll(parsed.swings);
        if (names[0]) setPlayerA(names[0]);
      } else {
        setSwingsBAll(parsed.swings);
        if (names[0]) setPlayerB(names[0]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to parse CSV');
    }
  };

  const handleLoadSheet = async (side: 'A' | 'B') => {
    const url = side === 'A' ? gsheetUrlA : gsheetUrlB;
    const csvUrl = toGoogleSheetCsvUrl(url);
    if (!csvUrl) {
      setError('Enter a valid Google Sheets URL.');
      return;
    }
    setError(null);
    try {
      const res = await fetch(csvUrl, { cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const parsed = parseDkExportCsv(await res.text());
      if (parsed.swings.length === 0) throw new Error('No swings found in Google Sheet.');
      const names = Array.from(new Set(parsed.swings.map((s) => s.playerName).filter(Boolean))).sort();
      if (side === 'A') {
        setSwingsAAll(parsed.swings);
        if (names[0]) setPlayerA(names[0]);
      } else {
        setSwingsBAll(parsed.swings);
        if (names[0]) setPlayerB(names[0]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load Google Sheet');
    }
  };

  const selectGroup = (list: SwingRecord[], key: string): SwingRecord[] => {
    const mid = Math.ceil(list.length / 2);
    if (key === '__first_half__') return list.slice(0, mid);
    if (key === '__second_half__') return list.slice(mid);
    if (key === '__all__') return list;
    return list.filter((s) => s.playerName === key);
  };

  const swingsA = useMemo(() => selectGroup(swingsAAll, playerA), [swingsAAll, playerA]);
  const swingsB = useMemo(() => selectGroup(swingsBAll, playerB), [swingsBAll, playerB]);

  const activeSwingA = useMemo(
    () => swingsA.find((s) => s.index === selIdxA) ?? swingsA[0] ?? null,
    [swingsA, selIdxA]
  );
  const activeSwingB = useMemo(
    () => swingsB.find((s) => s.index === selIdxB) ?? swingsB[0] ?? null,
    [swingsB, selIdxB]
  );

  const summarize = (list: SwingRecord[]) => ({
    count: list.length,
    barrel: computeMetricRange(list.map((s) => s.maximumBarrelSpeed)),
    hand: computeMetricRange(list.map((s) => s.maximumHandSpeed)),
    ev: computeMetricRange(list.map((s) => s.potentialExitVelocity)),
    dist: computeMetricRange(list.map((s) => s.potentialDistance)),
    attack: computeMetricRange(list.map((s) => s.attackAngle)),
    power: computeMetricRange(list.map((s) => s.appliedSwingPower)),
  });

  const sA = useMemo(() => summarize(swingsA), [swingsA]);
  const sB = useMemo(() => summarize(swingsB), [swingsB]);

  // Chart 1: Overlaid Barrel Speed Timeline
  const tlW = 460;
  const tlH = 220;
  const tlPad = { top: 18, right: 16, bottom: 28, left: 38 };
  const maxLen = Math.max(2, swingsA.length, swingsB.length);
  const allSpeeds = [...swingsA, ...swingsB]
    .map((s) => s.maximumBarrelSpeed)
    .filter((v): v is number => v !== undefined);
  const minSpd = allSpeeds.length > 0 ? Math.min(...allSpeeds) - 3 : 30;
  const maxSpd = allSpeeds.length > 0 ? Math.max(...allSpeeds) + 3 : 75;
  const tlX = (i: number) =>
    tlPad.left + (i / Math.max(1, maxLen - 1)) * (tlW - tlPad.left - tlPad.right);
  const tlY = (v: number) =>
    tlPad.top +
    (tlH - tlPad.top - tlPad.bottom) * (1 - (v - minSpd) / Math.max(1, maxSpd - minSpd));

  const ptsA: Point2D[] = swingsA
    .map((s, i) => (s.maximumBarrelSpeed !== undefined ? { x: tlX(i), y: tlY(s.maximumBarrelSpeed) } : null))
    .filter((p): p is Point2D => p !== null);
  const ptsB: Point2D[] = swingsB
    .map((s, i) => (s.maximumBarrelSpeed !== undefined ? { x: tlX(i), y: tlY(s.maximumBarrelSpeed) } : null))
    .filter((p): p is Point2D => p !== null);

  // Chart 2: Overlaid Attack Angle vs Potential Distance
  const scW = 460;
  const scH = 220;
  const scPad = { top: 18, right: 16, bottom: 28, left: 38 };
  const scX = (ang: number) =>
    scPad.left + ((Math.min(45, Math.max(-45, ang)) + 45) / 90) * (scW - scPad.left - scPad.right);
  const scY = (dist: number) =>
    scPad.top +
    (scH - scPad.top - scPad.bottom) * (1 - Math.min(260, Math.max(0, dist)) / 260);

  // Chart 3: Overlaid Zone Heatmap
  const zW = 340;
  const zH = 256;
  const zPad = { top: 18, right: 18, bottom: 30, left: 36 };
  const zX = (x: number) =>
    zPad.left + ((Math.min(20, Math.max(-40, x)) + 40) / 60) * (zW - zPad.left - zPad.right);
  const zY = (z: number) =>
    zPad.top +
    (zH - zPad.top - zPad.bottom) * (1 - (Math.min(15, Math.max(-40, z)) + 40) / 55);
  const combinedGrid = useMemo(
    () =>
      computeProvisionalZoneGrid([...swingsA, ...swingsB], 'maximumBarrelSpeed', {
        xMin: -40,
        xMax: 20,
        zMin: -40,
        zMax: 15,
      }),
    [swingsA, swingsB]
  );

  const kpiCards = [
    { label: 'Barrel Speed (Avg / Max)', a: `${fmt(sA.barrel.avg)} / ${fmt(sA.barrel.max)} mph`, b: `${fmt(sB.barrel.avg)} / ${fmt(sB.barrel.max)} mph` },
    { label: 'Potential EV (Avg / Max)', a: `${fmt(sA.ev.avg)} / ${fmt(sA.ev.max)} mph`, b: `${fmt(sB.ev.avg)} / ${fmt(sB.ev.max)} mph` },
    { label: 'Launch / Attack Angle (Avg)', a: `${fmt(sA.attack.avg)}°`, b: `${fmt(sB.attack.avg)}°` },
    { label: 'Potential Distance (Avg)', a: `${fmt(sA.dist.avg, 0)} ft`, b: `${fmt(sB.dist.avg, 0)} ft` },
    { label: 'Hand Speed (Avg)', a: `${fmt(sA.hand.avg)} mph`, b: `${fmt(sB.hand.avg)} mph` },
    { label: 'Swing Power (Avg)', a: `${fmt(sA.power.avg, 0)} W`, b: `${fmt(sB.power.avg, 0)} W` },
  ];

  return (
    <div className="viz-stack">
      {/* Dataset A & Dataset B Loaders */}
      <section className="panel panel-glow">
        <div className="panel-header">
          <span>Player Comparison — Visual Overlay</span>
          <div style={{ display: 'flex', gap: '0.8rem', fontSize: '0.8rem' }}>
            <span style={{ color: '#38bdf8', fontWeight: 700 }}>● Player A ({sA.count})</span>
            <span style={{ color: '#f59e0b', fontWeight: 700 }}>◆ Player B ({sB.count})</span>
          </div>
        </div>
        {error && <div style={{ color: 'var(--danger)', fontSize: '0.85rem', marginBottom: '0.6rem' }}>{error}</div>}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '0.85rem' }}>
          <div style={{ padding: '0.7rem', borderRadius: 8, border: '1px solid #38bdf8', background: 'var(--panel-elevated)' }}>
            <div style={{ fontWeight: 700, marginBottom: '0.45rem', fontSize: '0.88rem', color: '#38bdf8' }}>● Dataset / Player A</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', marginBottom: '0.45rem' }}>
              <input type="url" placeholder="Google Sheet URL A..." value={gsheetUrlA} onChange={(e) => setGsheetUrlA(e.target.value)} className="zone-select" style={{ flex: 1, minWidth: 130 }} />
              <button type="button" className="button secondary" onClick={() => void handleLoadSheet('A')}>Load</button>
              <label className="button secondary">CSV<input type="file" accept=".csv,text/csv" onChange={(e) => void handleUpload('A', e)} style={{ display: 'none' }} /></label>
            </div>
            <select className="zone-select" style={{ width: '100%' }} value={playerA} onChange={(e) => setPlayerA(e.target.value)}>
              <option value="__first_half__">First Half of Swings (Test A)</option>
              <option value="__all__">All Swings in Dataset A ({swingsAAll.length})</option>
              {playersA.map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
          </div>

          <div style={{ padding: '0.7rem', borderRadius: 8, border: '1px solid #f59e0b', background: 'var(--panel-elevated)' }}>
            <div style={{ fontWeight: 700, marginBottom: '0.45rem', fontSize: '0.88rem', color: '#f59e0b' }}>◆ Dataset / Player B</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', marginBottom: '0.45rem' }}>
              <input type="url" placeholder="Google Sheet URL B..." value={gsheetUrlB} onChange={(e) => setGsheetUrlB(e.target.value)} className="zone-select" style={{ flex: 1, minWidth: 130 }} />
              <button type="button" className="button secondary" onClick={() => void handleLoadSheet('B')}>Load</button>
              <label className="button secondary">CSV<input type="file" accept=".csv,text/csv" onChange={(e) => void handleUpload('B', e)} style={{ display: 'none' }} /></label>
            </div>
            <select className="zone-select" style={{ width: '100%' }} value={playerB} onChange={(e) => setPlayerB(e.target.value)}>
              <option value="__second_half__">Second Half of Swings (Test B)</option>
              <option value="__all__">All Swings in Dataset B ({swingsBAll.length})</option>
              {playersB.map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
          </div>
        </div>
      </section>

      {/* Duplicated KPI Cards with A / B Markers */}
      <section style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.75rem' }}>
        {kpiCards.map((c) => (
          <div key={c.label} className="panel" style={{ padding: '0.75rem' }}>
            <div style={{ fontSize: '0.76rem', color: 'var(--muted)', marginBottom: '0.4rem' }}>{c.label}</div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.9rem', fontWeight: 700 }}>
              <span style={{ color: '#38bdf8' }}>A: {c.a}</span>
              <span style={{ color: '#f59e0b' }}>B: {c.b}</span>
            </div>
          </div>
        ))}
      </section>

      {/* Overlaid Charts */}
      <section style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '1rem' }}>
        <div className="panel panel-glow">
          <div className="panel-header"><span>Barrel Speed Timeline (A vs B)</span></div>
          <svg viewBox={`0 0 ${tlW} ${tlH}`} className="chart-svg">
            {ptsA.length > 1 && <path d={buildSmoothSplinePath(ptsA)} fill="none" stroke="#38bdf8" strokeWidth={2} />}
            {ptsB.length > 1 && <path d={buildSmoothSplinePath(ptsB)} fill="none" stroke="#f59e0b" strokeWidth={2} />}
            {ptsA.map((p, i) => (
              <circle
                key={`ta-${i}`}
                cx={p.x}
                cy={p.y}
                r={hoveredPos === i ? 5.5 : 3.5}
                fill="#38bdf8"
                style={{ cursor: 'pointer' }}
                onMouseEnter={() => setHoveredPos(i)}
                onMouseLeave={() => setHoveredPos(null)}
                onClick={() => setSelIdxA(swingsA[i]?.index ?? null)}
              />
            ))}
            {ptsB.map((p, i) => (
              <rect
                key={`tb-${i}`}
                x={p.x - (hoveredPos === i ? 4.5 : 3)}
                y={p.y - (hoveredPos === i ? 4.5 : 3)}
                width={hoveredPos === i ? 9 : 6}
                height={hoveredPos === i ? 9 : 6}
                fill="#f59e0b"
                transform={`rotate(45 ${p.x} ${p.y})`}
                style={{ cursor: 'pointer' }}
                onMouseEnter={() => setHoveredPos(i)}
                onMouseLeave={() => setHoveredPos(null)}
                onClick={() => setSelIdxB(swingsB[i]?.index ?? null)}
              />
            ))}
          </svg>
        </div>

        <div className="panel panel-glow">
          <div className="panel-header"><span>Launch Angle vs Distance (A vs B)</span></div>
          <svg viewBox={`0 0 ${scW} ${scH}`} className="chart-svg">
            <line x1={scX(0)} x2={scX(0)} y1={scPad.top} y2={scH - scPad.bottom} stroke="#334155" strokeDasharray="3 3" />
            {swingsA.map((s, i) =>
              s.attackAngle !== undefined && s.potentialDistance !== undefined ? (
                <circle
                  key={`sa-${s.index}`}
                  cx={scX(s.attackAngle)}
                  cy={scY(s.potentialDistance)}
                  r={hoveredPos === i ? 6 : 4}
                  fill="#38bdf8"
                  fillOpacity={0.85}
                  style={{ cursor: 'pointer' }}
                  onMouseEnter={() => setHoveredPos(i)}
                  onMouseLeave={() => setHoveredPos(null)}
                  onClick={() => setSelIdxA(s.index)}
                />
              ) : null
            )}
            {swingsB.map((s, i) =>
              s.attackAngle !== undefined && s.potentialDistance !== undefined ? (
                <rect
                  key={`sb-${s.index}`}
                  x={scX(s.attackAngle) - 3.5}
                  y={scY(s.potentialDistance) - 3.5}
                  width={7}
                  height={7}
                  fill="#f59e0b"
                  fillOpacity={0.85}
                  transform={`rotate(45 ${scX(s.attackAngle)} ${scY(s.potentialDistance)})`}
                  style={{ cursor: 'pointer' }}
                  onMouseEnter={() => setHoveredPos(i)}
                  onMouseLeave={() => setHoveredPos(null)}
                  onClick={() => setSelIdxB(s.index)}
                />
              ) : null
            )}
          </svg>
        </div>

        <div className="panel panel-glow">
          <div className="panel-header"><span>Impact Zone Heatmap (A vs B)</span></div>
          <svg viewBox={`0 0 ${zW} ${zH}`} className="chart-svg">
            {combinedGrid.cells.map((cell) => {
              const rx = zX(cell.xMin);
              const ry = zY(cell.zMax);
              const rw = zX(cell.xMax) - rx;
              const rh = zY(cell.zMin) - ry;
              return <rect key={`c-${cell.row}-${cell.col}`} x={rx} y={ry} width={rw} height={rh} fill="rgba(15, 23, 42, 0.35)" stroke="#273552" strokeWidth={0.9} />;
            })}
            {swingsA.map((s, i) =>
              s.impactLocationX !== undefined && s.impactLocationZ !== undefined ? (
                <circle
                  key={`za-${s.index}`}
                  cx={zX(s.impactLocationX)}
                  cy={zY(s.impactLocationZ)}
                  r={hoveredPos === i ? 6 : 4}
                  fill="#38bdf8"
                  stroke="#0b101b"
                  strokeWidth={0.8}
                  style={{ cursor: 'pointer' }}
                  onMouseEnter={() => setHoveredPos(i)}
                  onMouseLeave={() => setHoveredPos(null)}
                  onClick={() => setSelIdxA(s.index)}
                />
              ) : null
            )}
            {swingsB.map((s, i) =>
              s.impactLocationX !== undefined && s.impactLocationZ !== undefined ? (
                <rect
                  key={`zb-${s.index}`}
                  x={zX(s.impactLocationX) - 3.5}
                  y={zY(s.impactLocationZ) - 3.5}
                  width={7}
                  height={7}
                  fill="#f59e0b"
                  stroke="#0b101b"
                  strokeWidth={0.8}
                  transform={`rotate(45 ${zX(s.impactLocationX)} ${zY(s.impactLocationZ)})`}
                  style={{ cursor: 'pointer' }}
                  onMouseEnter={() => setHoveredPos(i)}
                  onMouseLeave={() => setHoveredPos(null)}
                  onClick={() => setSelIdxB(s.index)}
                />
              ) : null
            )}
          </svg>
        </div>
      </section>

      {/* Dual-Player Hover Card */}
      {hoveredPos !== null && (swingsA[hoveredPos] || swingsB[hoveredPos]) && (
        <section className="panel" style={{ padding: '0.75rem', borderColor: 'var(--accent)' }}>
          <div style={{ fontWeight: 700, fontSize: '0.85rem', marginBottom: '0.4rem' }}>
            Swing Position #{hoveredPos + 1} Comparison
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '0.75rem', fontSize: '0.82rem' }}>
            <div style={{ color: '#38bdf8' }}>
              <strong>● Player A (#{swingsA[hoveredPos]?.index ?? '—'}):</strong>{' '}
              Barrel {fmt(swingsA[hoveredPos]?.maximumBarrelSpeed)} mph · EV {fmt(swingsA[hoveredPos]?.potentialExitVelocity)} mph · Launch {fmt(swingsA[hoveredPos]?.attackAngle, 0)}° · Dist {fmt(swingsA[hoveredPos]?.potentialDistance, 0)} ft
            </div>
            <div style={{ color: '#f59e0b' }}>
              <strong>◆ Player B (#{swingsB[hoveredPos]?.index ?? '—'}):</strong>{' '}
              Barrel {fmt(swingsB[hoveredPos]?.maximumBarrelSpeed)} mph · EV {fmt(swingsB[hoveredPos]?.potentialExitVelocity)} mph · Launch {fmt(swingsB[hoveredPos]?.attackAngle, 0)}° · Dist {fmt(swingsB[hoveredPos]?.potentialDistance, 0)} ft
            </div>
          </div>
        </section>
      )}

      {/* Side-by-Side 3D Bat Views */}
      <section style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: '1rem' }}>
        {activeSwingA && (
          <div className="panel panel-glow">
            <div className="panel-header">
              <span style={{ color: '#38bdf8' }}>● Player A — Swing #{activeSwingA.index}</span>
            </div>
            <BatSwing3DPanel swing={activeSwingA} swings={swingsA} onSelectSwingIndex={setSelIdxA} />
          </div>
        )}
        {activeSwingB && (
          <div className="panel panel-glow">
            <div className="panel-header">
              <span style={{ color: '#f59e0b' }}>◆ Player B — Swing #{activeSwingB.index}</span>
            </div>
            <BatSwing3DPanel swing={activeSwingB} swings={swingsB} onSelectSwingIndex={setSelIdxB} />
          </div>
        )}
      </section>

      {/* Top 10 Swings for Both Players (Sortable) */}
      <section style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '1rem' }}>
        {[
          { label: '● Player A — Top 10 Swings', color: '#38bdf8', list: sortTop10(swingsA), onPick: setSelIdxA },
          { label: '◆ Player B — Top 10 Swings', color: '#f59e0b', list: sortTop10(swingsB), onPick: setSelIdxB },
        ].map((grp) => (
          <div key={grp.label} className="panel panel-glow">
            <div className="panel-header"><span style={{ color: grp.color }}>{grp.label}</span></div>
            <table className="data-table" style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem' }}>
              <thead>
                <tr>
                  {(
                    [
                      { key: 'index', label: '#', align: 'left' },
                      { key: 'maximumBarrelSpeed', label: 'Barrel', align: 'right' },
                      { key: 'potentialExitVelocity', label: 'EV', align: 'right' },
                      { key: 'attackAngle', label: 'Launch', align: 'right' },
                      { key: 'potentialDistance', label: 'Dist', align: 'right' },
                    ] as const
                  ).map((col) => (
                    <th
                      key={col.key}
                      style={{ textAlign: col.align, padding: '0.4rem', cursor: 'pointer', userSelect: 'none' }}
                      onClick={() => toggleTopSort(col.key)}
                    >
                      {col.label}{' '}
                      {topSortKey === col.key ? (topSortDir === 'desc' ? '▼' : '▲') : ''}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {grp.list.map((s) => (
                  <tr key={s.index} style={{ borderTop: '1px solid var(--border)', cursor: 'pointer' }} onClick={() => grp.onPick(s.index)}>
                    <td style={{ padding: '0.4rem', fontWeight: 700 }}>#{s.index}</td>
                    <td style={{ textAlign: 'right', padding: '0.4rem' }}>{fmt(s.maximumBarrelSpeed)} mph</td>
                    <td style={{ textAlign: 'right', padding: '0.4rem' }}>{fmt(s.potentialExitVelocity)} mph</td>
                    <td style={{ textAlign: 'right', padding: '0.4rem' }}>{fmt(s.attackAngle, 0)}°</td>
                    <td style={{ textAlign: 'right', padding: '0.4rem' }}>{fmt(s.potentialDistance, 0)} ft</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
      </section>
    </div>
  );
}
