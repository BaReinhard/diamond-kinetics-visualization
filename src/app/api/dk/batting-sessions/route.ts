import { NextRequest, NextResponse } from 'next/server';
import { DiamondKineticsClient } from '@/lib/dk';
import { handleDkRouteError, parseSessionQuery } from '@/lib/dk/route-helpers';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const client = DiamondKineticsClient.fromEnv();
    const options = parseSessionQuery(request, { defaultLastUpdatedToday: true });
    const result = await client.listBattingSessions(options);
    return NextResponse.json(result);
  } catch (error) {
    return handleDkRouteError(error);
  }
}
