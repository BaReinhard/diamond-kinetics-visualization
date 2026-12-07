'use client';

import { useState } from 'react';
import { SwingVisualizer } from './SwingVisualizer';
import { PlayerComparisonView } from './PlayerComparisonView';

type DashboardTab = 'visualizer' | 'compare';

export function SessionDashboard() {
  const [tab, setTab] = useState<DashboardTab>('visualizer');

  return (
    <main className="container">
      <header className="header">
        <div>
          <h1 className="title">Diamond Kinetics Swing Visualizer</h1>
          <p className="subtitle">
            Explore swing telemetry, provisional zone heatmaps, 3D bat paths, and player comparisons.
          </p>
        </div>
      </header>

      <div className="tabs" role="tablist" aria-label="Dashboard views">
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
      </div>

      {tab === 'visualizer' ? <SwingVisualizer /> : <PlayerComparisonView />}
    </main>
  );
}
