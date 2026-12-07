import fs from 'node:fs/promises';
import path from 'node:path';
import { NextResponse } from 'next/server';
import { parseDkExportCsv } from '@/lib/dk/csv-export';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const csvPath = path.join(process.cwd(), 'data', 'sheet-export.csv');
    const csvText = await fs.readFile(csvPath, 'utf8');
    const parsed = parseDkExportCsv(csvText);

    return NextResponse.json({
      sourceFile: 'data/sheet-export.csv',
      ...parsed,
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : 'Failed to load Diamond Kinetics export CSV.',
      },
      { status: 500 }
    );
  }
}
