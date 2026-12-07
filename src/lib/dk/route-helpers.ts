import { NextRequest, NextResponse } from 'next/server';
import { DiamondKineticsApiError, SessionQueryOptions } from '@/lib/dk';
import { getStartOfTodayIso } from './date';

export interface ParseSessionQueryOptions {
  defaultLastUpdatedToday?: boolean;
  now?: Date;
}

export function parseSessionSearchParams(
  searchParams: URLSearchParams,
  options?: ParseSessionQueryOptions
): SessionQueryOptions {
  const userUuidsParam = searchParams.get('userUuids');
  const fieldsParam = searchParams.get('fields');

  let lastUpdated: string | undefined;
  if (searchParams.has('lastUpdated')) {
    lastUpdated = searchParams.get('lastUpdated')?.trim() || undefined;
  } else if (options?.defaultLastUpdatedToday) {
    lastUpdated = getStartOfTodayIso(options.now);
  }

  return {
    userUuids: userUuidsParam
      ? userUuidsParam.split(',').map((s) => s.trim()).filter(Boolean)
      : undefined,
    lastUpdated,
    fields: fieldsParam
      ? fieldsParam.split(',').map((s) => s.trim()).filter(Boolean)
      : undefined,
  };
}

export function parseSessionQuery(
  request: NextRequest,
  options?: ParseSessionQueryOptions
): SessionQueryOptions {
  return parseSessionSearchParams(request.nextUrl.searchParams, options);
}

export function handleDkRouteError(error: unknown): NextResponse {
  if (error instanceof DiamondKineticsApiError) {
    return NextResponse.json(
      {
        error: error.message,
        status: error.status,
        details: error.details ?? null,
      },
      { status: error.status >= 400 && error.status < 600 ? error.status : 502 }
    );
  }

  return NextResponse.json(
    { error: error instanceof Error ? error.message : 'Unexpected server error' },
    { status: 500 }
  );
}
