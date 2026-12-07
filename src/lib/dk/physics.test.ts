import assert from 'node:assert/strict';
import test from 'node:test';
import { BAT_PROFILES, calculateProjectedExitVelocity } from './physics';
import { computeMetricRange, filterSwingsByColumn, getTopSwings } from './stats';

test('calculateProjectedExitVelocity computes tee and live-pitch exit velocity', () => {
  const teeWood = calculateProjectedExitVelocity({
    barrelSpeedMph: 65,
    pitchSpeedMph: 0,
    collisionEfficiency: BAT_PROFILES.wood.collisionEfficiency,
  });
  assert.ok(Math.abs(teeWood - 78) < 1e-9);

  const liveWood = calculateProjectedExitVelocity({
    barrelSpeedMph: 70,
    pitchSpeedMph: 75,
    collisionEfficiency: BAT_PROFILES.wood.collisionEfficiency,
  });
  assert.ok(Math.abs(liveWood - 99) < 1e-9);

  const liveBbcor = calculateProjectedExitVelocity({
    barrelSpeedMph: 67,
    pitchSpeedMph: 80,
    collisionEfficiency: BAT_PROFILES.bbcor.collisionEfficiency,
  });
  // (1.22 * 67) + (0.22 * 80) = 81.74 + 17.6 = 99.34
  assert.ok(Math.abs(liveBbcor - 99.34) < 1e-9);
});

test('computeMetricRange returns min, avg, and max ignoring undefined entries', () => {
  const range = computeMetricRange([36, undefined, 67, 50]);
  assert.equal(range.min, 36);
  assert.equal(range.max, 67);
  assert.ok(range.avg !== null && Math.abs(range.avg - 51) < 1e-9);

  const empty = computeMetricRange([undefined]);
  assert.deepEqual(empty, { min: null, avg: null, max: null });
});

test('getTopSwings returns top N swings sorted descending by chosen metric', () => {
  const sample = [
    { id: 1, potentialExitVelocity: 62, maximumBarrelSpeed: 50, potentialDistance: 120, appliedSwingPower: 500 },
    { id: 2, potentialExitVelocity: 85, maximumBarrelSpeed: 67, potentialDistance: 245, appliedSwingPower: 1186 },
    { id: 3, potentialExitVelocity: 74, maximumBarrelSpeed: 58, potentialDistance: 185, appliedSwingPower: 900 },
    { id: 4, potentialExitVelocity: undefined, maximumBarrelSpeed: 61, potentialDistance: 190, appliedSwingPower: 950 },
  ];

  const byExit = getTopSwings(sample, 'potentialExitVelocity', 2);
  assert.deepEqual(byExit.map((s) => s.id), [2, 3]);

  const byBarrel = getTopSwings(sample, 'maximumBarrelSpeed', 2);
  assert.deepEqual(byBarrel.map((s) => s.id), [2, 4]);

  const filtered = filterSwingsByColumn(sample, {
    field: 'potentialDistance',
    operator: '>=',
    threshold: 185,
  });
  assert.deepEqual(filtered.map((s) => s.id), [2, 3, 4]);

  const topFiltered = getTopSwings(sample, 'maximumBarrelSpeed', 2, {
    field: 'appliedSwingPower',
    operator: '<=',
    threshold: 950,
  });
  assert.deepEqual(topFiltered.map((s) => s.id), [4, 3]);
});
