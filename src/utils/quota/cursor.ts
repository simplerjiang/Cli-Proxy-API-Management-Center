import type { CursorQuotaData, CursorUsagePayload } from '@/types';
import { normalizeNumberValue, normalizeStringValue } from './parsers';

export function buildCursorQuotaData(
  usage: CursorUsagePayload,
  profile: { email?: string }
): CursorQuotaData {
  const plan = usage.individualUsage?.plan;
  return {
    email: normalizeStringValue(profile.email),
    planType: normalizeStringValue(usage.membershipType),
    billingCycleEnd: usage.billingCycleEnd,
    onDemandEnabled: usage.individualUsage?.onDemand?.enabled ?? null,
    // Cursor's dashboard uses these two pools; plan.used / plan.limit is a different balance.
    windows: [
      { id: 'cursor_models', usedPercent: normalizeNumberValue(plan?.autoPercentUsed) },
      { id: 'other_models', usedPercent: normalizeNumberValue(plan?.apiPercentUsed) },
    ],
  };
}
