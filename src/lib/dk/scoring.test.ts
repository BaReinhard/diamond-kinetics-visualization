import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { parseDkExportCsv } from './csv-export';
import { evaluateSessionComposite, scoreAttackAngle } from './scoring';

test('scoreAttackAngle peaks near +12 deg and penalizes steep downward swings', () => {
  const ideal = scoreAttackAngle(12);
  const flat = scoreAttackAngle(0);
  const steepDown = scoreAttackAngle(-23);

  assert.ok(ideal > 0.99);
  assert.ok(flat < 0.55);
  assert.ok(steepDown < 0.05);
});

test('evaluateSessionComposite ranks optimal launch + high EV swing above steep downward chop', async () => {
  const csvPath = path.join(process.cwd(), 'data', 'sheet-export.csv');
  const csvText = await fs.readFile(csvPath, 'utf8');
  const parsed = parseDkExportCsv(csvText);

  const result = evaluateSessionComposite(parsed.swings);
  assert.equal(result.scored.length, 107);
  assert.ok(result.bestSwing !== null);
  assert.ok(result.bestSwing.compositeScore > 85);

  // Swing #26 has 1199W power and 83 mph EV, but -23° attack angle -> only 117 ft distance.
  const swing26 = result.scored.find((s) => s.index === 26);
  assert.ok(swing26 !== undefined);
  assert.ok(result.bestSwing.compositeScore > swing26.compositeScore);
  assert.ok(result.insights.length >= 3);
});
