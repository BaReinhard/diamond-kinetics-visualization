'use client';

import { ChangeEvent, useEffect, useMemo, useState } from 'react';
import { parseDkExportCsv, SwingRecord, toGoogleSheetCsvUrl } from '@/lib/dk/csv-export';
import { computeMetricRange } from '@/lib/dk/stats';

function fmt(val: number | null | undefined, digits = 1, suffix = ''): string {
  if (val === undefined || val === null || Number.isNaN(val)) return '—';
  return `${val.toFixed(digits)}${suffix}`;
}

function fmtDelta(
  a: number | null | undefined,
  b: number | null | undefined,
  digits = 1,
  suffix = ''
): string {
  if (a === undefined || a === null || b === undefined || b === null) return '—';
  const d = a - b;
  const sign = d > 0 ? '+' : '';
  return `${sign}${d.toFixed(digits)}${suffix}`;
}

export function PlayerComparisonView() {
  const [swingsAAll, setSwingsAAll] = useState<SwingRecord[]>([]);
  const [swingsBAll, setSwingsBAll] = useState<SwingRecord[]>([]);
  const [playerA, setPlayerA] = useState<string>('__first_half__');
  const [playerB, setPlayerB] = useState<string>('__second_half__');
  const [gsheetUrlA, setGsheetUrlA] = useState('');
  const [gsheetUrlB, setGsheetUrlB] = useState('');
  const [error, setError] = useState<string | null>(null);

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

  const summarize = (list: SwingRecord[]) => ({
    count: list.length,
    barrel: computeMetricRange(list.map((s) => s.maximumBarrelSpeed)),
    hand: computeMetricRange(list.map((s) => s.maximumHandSpeed)),
    ev: computeMetricRange(list.map((s) => s.potentialExitVelocity)),
    dist: computeMetricRange(list.map((s) => s.potentialDistance)),
    attack: computeMetricRange(list.map((s) => s.attackAngle)),
    vba: computeMetricRange(list.map((s) => s.verticalBatAngle)),
    tti: computeMetricRange(list.map((s) => s.triggerToImpact)),
    power: computeMetricRange(list.map((s) => s.appliedSwingPower)),
  });

  const sA = useMemo(() => summarize(swingsA), [swingsA]);
  const sB = useMemo(() => summarize(swingsB), [swingsB]);

  const rows: Array<{
    label: string;
    a: number | null | undefined;
    b: number | null | undefined;
    digits?: number;
    suffix?: string;
  }> = [
    { label: 'Swing Count', a: sA.count, b: sB.count, digits: 0 },
    { label: 'Barrel Speed (Avg)', a: sA.barrel.avg, b: sB.barrel.avg, suffix: ' mph' },
    { label: 'Barrel Speed (Max)', a: sA.barrel.max, b: sB.barrel.max, suffix: ' mph' },
    { label: 'Hand Speed (Avg)', a: sA.hand.avg, b: sB.hand.avg, suffix: ' mph' },
    { label: 'Potential EV (Avg)', a: sA.ev.avg, b: sB.ev.avg, suffix: ' mph' },
    { label: 'Potential EV (Max)', a: sA.ev.max, b: sB.ev.max, suffix: ' mph' },
    { label: 'Potential Distance (Avg)', a: sA.dist.avg, b: sB.dist.avg, digits: 0, suffix: ' ft' },
    { label: 'Launch / Attack Angle (Avg)', a: sA.attack.avg, b: sB.attack.avg, suffix: '°' },
    { label: 'Vertical Bat Angle (Avg)', a: sA.vba.avg, b: sB.vba.avg, suffix: '°' },
    { label: 'Trigger To Impact (Avg)', a: sA.tti.avg, b: sB.tti.avg, digits: 0, suffix: ' ms' },
    { label: 'Applied Swing Power (Avg)', a: sA.power.avg, b: sB.power.avg, digits: 0, suffix: ' W' },
  ];

  return (
    <div className="viz-stack">
      <section className="panel panel-glow">
        <div className="panel-header">
          <span>Side-by-Side Player Comparison (2 Independent Datasets)</span>
        </div>

        {error && (
          <div style={{ color: 'var(--danger)', fontSize: '0.85rem', marginBottom: '0.75rem' }}>
            {error}
          </div>
        )}

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1rem', marginBottom: '1rem' }}>
          <div style={{ padding: '0.75rem', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--panel-elevated)' }}>
            <div style={{ fontWeight: 700, marginBottom: '0.5rem', fontSize: '0.9rem' }}>Dataset A</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', marginBottom: '0.5rem' }}>
              <input
                type="url"
                placeholder="Google Sheet URL A..."
                value={gsheetUrlA}
                onChange={(e) => setGsheetUrlA(e.target.value)}
                className="zone-select"
                style={{ flex: 1, minWidth: 140 }}
              />
              <button type="button" className="button secondary" onClick={() => void handleLoadSheet('A')}>
                Load
              </button>
              <label className="button secondary">
                CSV
                <input type="file" accept=".csv,text/csv" onChange={(e) => void handleUpload('A', e)} style={{ display: 'none' }} />
              </label>
            </div>
            <select className="zone-select" style={{ width: '100%' }} value={playerA} onChange={(e) => setPlayerA(e.target.value)}>
              <option value="__first_half__">First Half of Swings (Test A)</option>
              <option value="__all__">All Swings in Dataset A ({swingsAAll.length})</option>
              {playersA.map((p) => (
                <option key={p} value={p}>{p}</option>
              ))}
            </select>
          </div>

          <div style={{ padding: '0.75rem', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--panel-elevated)' }}>
            <div style={{ fontWeight: 700, marginBottom: '0.5rem', fontSize: '0.9rem' }}>Dataset B</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', marginBottom: '0.5rem' }}>
              <input
                type="url"
                placeholder="Google Sheet URL B..."
                value={gsheetUrlB}
                onChange={(e) => setGsheetUrlB(e.target.value)}
                className="zone-select"
                style={{ flex: 1, minWidth: 140 }}
              />
              <button type="button" className="button secondary" onClick={() => void handleLoadSheet('B')}>
                Load
              </button>
              <label className="button secondary">
                CSV
                <input type="file" accept=".csv,text/csv" onChange={(e) => void handleUpload('B', e)} style={{ display: 'none' }} />
              </label>
            </div>
            <select className="zone-select" style={{ width: '100%' }} value={playerB} onChange={(e) => setPlayerB(e.target.value)}>
              <option value="__second_half__">Second Half of Swings (Test B)</option>
              <option value="__all__">All Swings in Dataset B ({swingsBAll.length})</option>
              {playersB.map((p) => (
                <option key={p} value={p}>{p}</option>
              ))}
            </select>
          </div>
        </div>

        <div style={{ overflowX: 'auto' }}>
          <table className="data-table" style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr>
                <th style={{ textAlign: 'left', padding: '0.6rem' }}>Metric</th>
                <th style={{ textAlign: 'right', padding: '0.6rem' }}>Dataset A</th>
                <th style={{ textAlign: 'right', padding: '0.6rem' }}>Dataset B</th>
                <th style={{ textAlign: 'right', padding: '0.6rem' }}>Δ (A − B)</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.label} style={{ borderTop: '1px solid var(--border)' }}>
                  <td style={{ padding: '0.6rem' }}>{r.label}</td>
                  <td style={{ textAlign: 'right', padding: '0.6rem', fontWeight: 600 }}>
                    {fmt(r.a, r.digits ?? 1, r.suffix ?? '')}
                  </td>
                  <td style={{ textAlign: 'right', padding: '0.6rem', fontWeight: 600 }}>
                    {fmt(r.b, r.digits ?? 1, r.suffix ?? '')}
                  </td>
                  <td style={{ textAlign: 'right', padding: '0.6rem', color: 'var(--accent)' }}>
                    {fmtDelta(r.a, r.b, r.digits ?? 1, r.suffix ?? '')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
