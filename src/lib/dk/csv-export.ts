import { BattingSession } from './types';

export interface SwingRecord {
  index: number;
  userUuid: string;
  playerName: string;
  battingOrientation: string;
  sessionUuid: string;
  sessionCreatedDateTime: string;
  swingUuid: string;
  swingCreatedDateTime: string;
  appliedSwingPower?: number;
  maximumAcceleration?: number;
  impactMomentum?: number;
  maximumHandSpeed?: number;
  maximumBarrelSpeed?: number;
  speedEfficiency?: number;
  triggerToImpact?: number;
  attackAngle?: number;
  handCast?: number;
  distanceInTheZone?: number;
  verticalBatAngle?: number;
  impactLocationX?: number;
  impactLocationY?: number;
  impactLocationZ?: number;
  potentialExitVelocity?: number;
  potentialDistance?: number;
}

export interface ParsedDkExport {
  sessions: BattingSession[];
  swings: SwingRecord[];
}

function parseCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      cells.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

function toNumber(value: string | undefined): number | undefined {
  if (!value) return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function average(values: Array<number | undefined>): number | undefined {
  const nums = values.filter((v): v is number => v !== undefined);
  if (nums.length === 0) return undefined;
  return nums.reduce((sum, n) => sum + n, 0) / nums.length;
}

/**
 * Parses a Diamond Kinetics SwingTracker CSV export (including the 3-row header
 * with dotted machine keys on row 1, group names on row 2, and labels on row 3).
 */
export function parseDkExportCsv(csvText: string): ParsedDkExport {
  const lines = csvText
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .filter((line) => line.trim().length > 0);

  if (lines.length < 2) {
    return { sessions: [], swings: [] };
  }

  const headers = parseCsvLine(lines[0]).map((h) => h.replace(/\s+/g, ' ').trim());
  const headerIndex = new Map<string, number>();
  headers.forEach((key, idx) => headerIndex.set(key, idx));

  // DK exports include two descriptive sub-header rows ("Player,..." and "UUID,First Name,...").
  let dataStartIdx = 1;
  if (lines.length > 2 && /^Player\b/i.test(lines[1])) {
    dataStartIdx = lines.length > 3 && /^UUID\b/i.test(lines[2]) ? 3 : 2;
  }

  const getCell = (row: string[], key: string): string => {
    const idx = headerIndex.get(key);
    return idx !== undefined ? row[idx] ?? '' : '';
  };

  const swings: SwingRecord[] = [];

  for (let i = dataStartIdx; i < lines.length; i += 1) {
    const row = parseCsvLine(lines[i]);
    const swingUuid = getCell(row, 'swing.uuid');
    const sessionUuid = getCell(row, 'session.uuid');
    if (!swingUuid && !sessionUuid) {
      continue;
    }

    const firstName = getCell(row, 'user.firstName');
    const lastName = getCell(row, 'user.lastName');
    const playerName = [firstName, lastName].filter(Boolean).join(' ') || 'Unknown Player';

    swings.push({
      index: swings.length + 1,
      userUuid: getCell(row, 'user.uuid'),
      playerName,
      battingOrientation: getCell(row, 'user.battingOrientation'),
      sessionUuid,
      sessionCreatedDateTime: getCell(row, 'session.createdDateTime'),
      swingUuid,
      swingCreatedDateTime: getCell(row, 'swing.createdDateTime'),
      appliedSwingPower: toNumber(getCell(row, 'swing.appliedSwingPower')),
      maximumAcceleration: toNumber(getCell(row, 'swing.maximumAcceleration')),
      impactMomentum: toNumber(getCell(row, 'swing.impactMomentum')),
      maximumHandSpeed: toNumber(getCell(row, 'swing.maximumHandSpeed')),
      maximumBarrelSpeed: toNumber(getCell(row, 'swing.maximumBarrelSpeed')),
      speedEfficiency: toNumber(getCell(row, 'swing.speedEfficiency')),
      triggerToImpact: toNumber(getCell(row, 'swing.triggerToImpact')),
      attackAngle: toNumber(getCell(row, 'swing.attackAngle')),
      handCast: toNumber(getCell(row, 'swing.handCast')),
      distanceInTheZone: toNumber(getCell(row, 'swing.distanceInTheZone')),
      verticalBatAngle: toNumber(getCell(row, 'swing.verticalBatAngle')),
      impactLocationX: toNumber(getCell(row, 'swing.barrelSlot-ImpactLocation(X)')),
      impactLocationY: toNumber(getCell(row, 'swing.barrelSlot-ImpactLocation(Y)')),
      impactLocationZ: toNumber(getCell(row, 'swing.barrelSlot-ImpactLocation(Z)')),
      potentialExitVelocity: toNumber(getCell(row, 'swing.potentialExitVelocity')),
      potentialDistance: toNumber(getCell(row, 'swing.potentialDistance')),
    });
  }

  const bySession = new Map<string, SwingRecord[]>();
  for (const swing of swings) {
    const key = swing.sessionUuid || 'default-session';
    const existing = bySession.get(key) ?? [];
    existing.push(swing);
    bySession.set(key, existing);
  }

  const sessions: BattingSession[] = Array.from(bySession.entries()).map(
    ([sessionUuid, group]) => {
      const first = group[0];
      const last = group[group.length - 1];
      const barrelSpeeds = group
        .map((s) => s.maximumBarrelSpeed)
        .filter((v): v is number => v !== undefined);

      return {
        uuid: sessionUuid,
        userUuid: first.userUuid,
        playerName: first.playerName,
        title: `CSV Swing Export (${first.battingOrientation || 'Hitter'})`,
        createdAt: first.sessionCreatedDateTime || first.swingCreatedDateTime,
        lastUpdated: last.swingCreatedDateTime || first.sessionCreatedDateTime,
        swingCount: group.length,
        maxBarrelSpeedMph:
          barrelSpeeds.length > 0 ? Math.max(...barrelSpeeds) : undefined,
        avgBarrelSpeedMph: average(barrelSpeeds),
        avgAttackAngleDeg: average(group.map((s) => s.attackAngle)),
        avgTimeToImpactMs: average(group.map((s) => s.triggerToImpact)),
        notes: `Imported ${group.length} swings from Diamond Kinetics CSV export.`,
      };
    }
  );

  return { sessions, swings };
}

export function toGoogleSheetCsvUrl(inputUrl: string): string | null {
  const trimmed = inputUrl.trim();
  const match = trimmed.match(/docs\.google\.com\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (!match) return null;
  const sheetId = match[1];
  const gidMatch = trimmed.match(/[?&#]gid=(\d+)/);
  const gid = gidMatch ? gidMatch[1] : '0';
  return `https://docs.google.com/spreadsheets/d/${sheetId}/export?format=csv&gid=${gid}`;
}
