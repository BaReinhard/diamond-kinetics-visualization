import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { parseDkExportCsv } from './csv-export';

test('parseDkExportCsv parses the 3-row DK header and aggregates session stats', async () => {
  const csvPath = path.join(process.cwd(), 'data', 'sheet-export.csv');
  const csv = await fs.readFile(csvPath, 'utf8');

  const parsed = parseDkExportCsv(csv);
  assert.equal(parsed.swings.length, 107);
  assert.equal(parsed.sessions.length, 1);

  const session = parsed.sessions[0];
  assert.equal(session.uuid, 'D53C3BFE-F77A-4EE1-B0BE-3957E4BBCDA0');
  assert.equal(session.userUuid, '0D408AF4-F412-4993-A471-BDC0767088F2');
  assert.equal(session.playerName, 'Brett Reinhard');
  assert.equal(session.swingCount, 107);
  assert.equal(session.maxBarrelSpeedMph, 67);

  const firstSwing = parsed.swings[0];
  assert.equal(firstSwing.battingOrientation, 'Lefty');
  assert.equal(firstSwing.maximumBarrelSpeed, 36);
  assert.equal(firstSwing.potentialExitVelocity, 44.33467437);
});

import { toGoogleSheetCsvUrl } from './csv-export';

test('toGoogleSheetCsvUrl converts edit URLs with gid to CSV export URLs', () => {
  const url =
    'https://docs.google.com/spreadsheets/d/1gWTwFhbCMZmPa76h9YJVz_UWkpaVfxBg2-0r3f-JfOk/edit?gid=123#gid=123';
  assert.equal(
    toGoogleSheetCsvUrl(url),
    'https://docs.google.com/spreadsheets/d/1gWTwFhbCMZmPa76h9YJVz_UWkpaVfxBg2-0r3f-JfOk/export?format=csv&gid=123'
  );
  assert.equal(toGoogleSheetCsvUrl('https://example.com/not-a-sheet'), null);
});
