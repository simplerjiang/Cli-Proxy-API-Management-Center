import { expect, test } from 'bun:test';
import { buildCursorQuotaData } from '../src/utils/quota/cursor';

test('uses the two dashboard pools even when the legacy plan balance is exhausted', () => {
  const usage = {
    membershipType: 'pro_plus',
    billingCycleEnd: '2026-11-13T08:08:07.000Z',
    individualUsage: {
      plan: { used: 7000, limit: 7000, remaining: 0, autoPercentUsed: 11.73, apiPercentUsed: 0 },
      onDemand: { enabled: false },
    },
  };
  const data = buildCursorQuotaData(usage, { email: 'cursor@example.com' });
  expect(data.windows).toEqual([
    { id: 'cursor_models', usedPercent: 11.73 },
    { id: 'other_models', usedPercent: 0 },
  ]);
  expect(data.email).toBe('cursor@example.com');
  expect(data.planType).toBe('pro_plus');
  expect(data.billingCycleEnd).toBe(usage.billingCycleEnd);
  expect(data.onDemandEnabled).toBe(false);
});

test('keeps missing quota and on-demand data unknown instead of reporting zero usage', () => {
  const data = buildCursorQuotaData({ individualUsage: { plan: {} } }, {});
  expect(data.windows.map((window) => window.usedPercent)).toEqual([null, null]);
  expect(data.onDemandEnabled).toBeNull();
  expect(data.email).toBeNull();
});
