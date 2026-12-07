import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSwingPlaneGeometry } from './swing-plane';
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
  attackAngle: 12,
  verticalBatAngle: -20,
  distanceInTheZone: 34,
  handCast: 2,
};

test('buildSwingPlaneGeometry positions lefty handle on -x side (screen-right in Catcher View) and impact at sweet spot', () => {
  const geom = buildSwingPlaneGeometry(baseSwing, 24);
  assert.equal(geom.barrelPath.length, 25);
  assert.equal(geom.handlePath.length, 25);
  assert.ok(geom.batHandle.x < 0);
  // Impact point is between handle (-x) and barrel tip (+x) for a lefty
  assert.ok(geom.batHandle.x < geom.impactPoint.x);
  assert.ok(geom.impactPoint.x < geom.batBarrelTip.x);
});

test('buildSwingPlaneGeometry mirrors handle side for righty batters', () => {
  const geom = buildSwingPlaneGeometry({ ...baseSwing, battingOrientation: 'Righty' }, 20);
  assert.ok(geom.batHandle.x > 0);
});
