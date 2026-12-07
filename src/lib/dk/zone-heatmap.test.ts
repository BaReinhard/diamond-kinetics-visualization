import test from 'node:test';
import assert from 'node:assert/strict';
import { computeProvisionalZoneGrid } from './zone-heatmap';
import { SwingRecord } from './csv-export';

const sampleSwings: SwingRecord[] = [
  {
    index: 1,
    userUuid: 'u1',
    playerName: 'Brett Reinhard',
    battingOrientation: 'Lefty',
    sessionUuid: 's1',
    sessionCreatedDateTime: '2026-12-06 20:00:00',
    swingUuid: 'sw1',
    swingCreatedDateTime: '2026-12-06 20:01:00',
    maximumBarrelSpeed: 60,
    impactLocationX: -30,
    impactLocationZ: 5,
  },
  {
    index: 2,
    userUuid: 'u1',
    playerName: 'Brett Reinhard',
    battingOrientation: 'Lefty',
    sessionUuid: 's1',
    sessionCreatedDateTime: '2026-12-06 20:00:00',
    swingUuid: 'sw2',
    swingCreatedDateTime: '2026-12-06 20:02:00',
    maximumBarrelSpeed: 50,
    impactLocationX: 10,
    impactLocationZ: -30,
  },
];

test('computeProvisionalZoneGrid bins swings into 3x3 cells', () => {
  const res = computeProvisionalZoneGrid(sampleSwings, 'maximumBarrelSpeed', {
    xMin: -40,
    xMax: 20,
    zMin: -40,
    zMax: 15,
  });

  assert.equal(res.cells.length, 9);
  const totalCount = res.cells.reduce((sum, c) => sum + c.count, 0);
  assert.equal(totalCount, 2);
  assert.equal(res.minMean, 50);
  assert.equal(res.maxMean, 60);
});

test('computeProvisionalZoneGrid handles empty input safely', () => {
  const res = computeProvisionalZoneGrid([], 'maximumBarrelSpeed');
  assert.equal(res.cells.length, 9);
  assert.equal(res.minMean, undefined);
  assert.equal(res.maxMean, undefined);
});
