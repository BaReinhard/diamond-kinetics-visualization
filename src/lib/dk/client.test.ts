import assert from 'node:assert/strict';
import test from 'node:test';
import { DiamondKineticsApiError, DiamondKineticsClient } from './client';
import { getStartOfTodayIso } from './date';
import { parseSessionSearchParams } from './route-helpers';

test('buildCollectionPath constructs root and user-scoped endpoints with query params', () => {
  const client = new DiamondKineticsClient({
    baseUrl: 'https://api.diamondkinetics.com/',
    demoMode: true,
  });

  assert.equal(client.buildCollectionPath('battingSessions'), '/battingSessions');
  assert.equal(
    client.buildCollectionPath('pitchingSessions', {
      userUuids: ['u-1', 'u-2'],
      lastUpdated: '2026-12-01T00:00:00Z',
      fields: ['uuid', 'maxVelocityMph'],
    }),
    '/users/u-1,u-2/pitchingSessions?lastUpdated=2026-12-01T00%3A00%3A00Z&fields=uuid%2CmaxVelocityMph'
  );
});

test('demo mode filters batting sessions by userUuid and lastUpdated', async () => {
  const client = new DiamondKineticsClient({
    baseUrl: 'https://api.diamondkinetics.com',
    demoMode: true,
  });

  const all = await client.listBattingSessions();
  assert.equal(all.source, 'demo');
  assert.equal(all.items.length, 3);

  const filtered = await client.listBattingSessions({
    userUuids: ['11111111-2222-4333-8444-555555555501'],
    lastUpdated: '2026-12-05T00:00:00Z',
  });
  assert.equal(filtered.items.length, 1);
  assert.equal(filtered.items[0]?.uuid, '9b4f8c10-2e44-4a9b-8e21-1f2a3b4c5d03');
});

test('api mode sends auth header and parses array payloads', async () => {
  let capturedUrl = '';
  let capturedAuth = '';

  const mockFetch: typeof fetch = async (input, init) => {
    capturedUrl = String(input);
    capturedAuth = (init?.headers as Record<string, string>)?.Authorization ?? '';
    return new Response(
      JSON.stringify([
        {
          uuid: 'sess-1',
          userUuid: 'user-1',
          createdAt: '2026-12-06T00:00:00Z',
          lastUpdated: '2026-12-06T01:00:00Z',
          maxVelocityMph: 90.2,
        },
      ]),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  };

  const client = new DiamondKineticsClient({
    baseUrl: 'https://api.diamondkinetics.com',
    apiKey: 'secret-token',
    demoMode: false,
    fetchImpl: mockFetch,
  });

  const res = await client.listPitchingSessions({ userUuids: ['user-1'] });
  assert.equal(capturedUrl, 'https://api.diamondkinetics.com/users/user-1/pitchingSessions');
  assert.equal(capturedAuth, 'Bearer secret-token');
  assert.equal(res.source, 'api');
  assert.equal(res.items[0]?.maxVelocityMph, 90.2);
});

test('api mode surfaces HTTP error codes via DiamondKineticsApiError', async () => {
  const mockFetch: typeof fetch = async () =>
    new Response(JSON.stringify({ message: 'Unauthorized' }), { status: 401 });

  const client = new DiamondKineticsClient({
    baseUrl: 'https://api.diamondkinetics.com',
    apiKey: 'bad-token',
    demoMode: false,
    fetchImpl: mockFetch,
  });

  await assert.rejects(
    () => client.listBattingSessions(),
    (err: unknown) =>
      err instanceof DiamondKineticsApiError && err.status === 401
  );
});

test('parseSessionSearchParams defaults lastUpdated to start of today when omitted', () => {
  const sampleNow = new Date(2026, 11, 6, 14, 16, 23);
  const expectedStart = getStartOfTodayIso(sampleNow);

  const defaulted = parseSessionSearchParams(new URLSearchParams(), {
    defaultLastUpdatedToday: true,
    now: sampleNow,
  });
  assert.equal(defaulted.lastUpdated, expectedStart);

  const cleared = parseSessionSearchParams(new URLSearchParams('lastUpdated='), {
    defaultLastUpdatedToday: true,
    now: sampleNow,
  });
  assert.equal(cleared.lastUpdated, undefined);
});
