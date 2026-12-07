# dk-app — Diamond Kinetics Integration

A Next.js + TypeScript application for integrating with the Diamond Kinetics Developer REST API (`/battingSessions`, `/pitchingSessions`, and `/users/:uuids/...`) and visualizing Diamond Kinetics SwingTracker CSV exports.

## Features

- **Swing CSV Export Visualizer** (`src/components/SwingVisualizer.tsx`, `src/lib/dk/csv-export.ts`):
  - Preloaded with the exported session in `data/sheet-export.csv` (`107` swings) via `/api/dk/export-data`
  - Interactive Swing Progression chart (Barrel Speed vs. Potential Exit Velocity)
  - Attack Angle vs. Potential Distance scatter plot color-coded by barrel speed
  - Barrel Slot Impact Location (`X` vs. `Z`) map with click-to-inspect swing metrics
  - Client-side **Upload DK CSV** button to load any Diamond Kinetics SwingTracker CSV export
- **Server-side DK API Client** (`src/lib/dk/client.ts`):
  - Queries `/battingSessions`, `/pitchingSessions`, and user-scoped batch endpoints `/users/:uuids/...`
  - Supports `lastUpdated` and `fields` query parameters
  - Keeps API credentials strictly server-side via Next.js App Router API routes (`src/app/api/dk/*`)
  - Includes **Demo Mode** (`DK_DEMO_MODE=true` or when `DK_API_KEY` is unset)

## Getting Started

1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env.local` and configure your Diamond Kinetics API credentials when ready:
   ```bash
   cp .env.example .env.local
   ```
   - Set `DK_API_BASE_URL` and `DK_API_KEY` from your Diamond Kinetics developer/partner account
   - Set `DK_DEMO_MODE=false` to query the live API
3. Run the development server:
   ```bash
   npm run dev
   ```
4. Run checks:
   ```bash
   npm run typecheck
   npm test
   npm run lint
   npm run build
   ```
