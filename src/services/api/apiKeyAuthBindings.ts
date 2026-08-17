import { apiClient } from './client';

export type BindableAuth = {
  authIndex: string;
  provider: string;
  label: string;
  disabled: boolean;
};

export const apiKeyAuthBindingsApi = {
  async listAuths(): Promise<BindableAuth[]> {
    const data = await apiClient.get<Record<string, unknown>>('/api-key-auth-bindings');
    const rawAuths = Array.isArray(data?.auths) ? data.auths : [];
    return rawAuths.reduce<BindableAuth[]>((result, item) => {
      if (!item || typeof item !== 'object') return result;
      const record = item as Record<string, unknown>;
      const authIndex = String(
        record['auth-index'] ?? record.authIndex ?? record['auth_index'] ?? ''
      ).trim();
      if (!authIndex) return result;
      result.push({
        authIndex,
        provider: String(record.provider ?? '').trim(),
        label: String(record.label ?? authIndex).trim(),
        disabled: Boolean(record.disabled),
      });
      return result;
    }, []);
  },
};
