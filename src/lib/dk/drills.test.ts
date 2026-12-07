import test from 'node:test';
import assert from 'node:assert/strict';
import { recommendDrills } from './drills';
import { SwingRecord } from './csv-export';

const baseSwing: SwingRecord = {
  index: 1,
  userUuid: 'u1',
  playerName: 'Brett Reinhard',
  battingOrientation: 'Lefty',
  sessionUuid: 's1',
  sessionCreatedDateTime: '2026-12-06 20:00:00',
  swingUuid: 'sw1',
  swingCreatedDateTime: '2026-12-06 20:01:00',
  attackAngle: -8,
  handCast: 7,
  triggerToImpact: 185,
  maximumBarrelSpeed: 52,
  distanceInTheZone: 27,
};

test('recommendDrills surfaces targeted drills for out-of-range metrics', () => {
  const recs = recommendDrills([baseSwing]);
  assert.ok(recs.length >= 2 && recs.length <= 4);
  assert.ok(recs.some((r) => r.id === 'attack-angle-low'));
  assert.ok(recs.some((r) => r.id === 'hand-cast'));
});

test('recommendDrills returns empty array for empty swings', () => {
  assert.deepEqual(recommendDrills([]), []);
});
