import { NextResponse } from 'next/server';
import { DiamondKineticsClient } from '@/lib/dk';

export const dynamic = 'force-dynamic';

export async function GET() {
  const client = DiamondKineticsClient.fromEnv();
  return NextResponse.json(client.getHealthStatus());
}
