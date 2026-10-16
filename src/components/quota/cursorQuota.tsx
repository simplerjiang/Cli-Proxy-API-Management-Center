import type { CursorQuotaData, CursorQuotaState, CursorUsagePayload } from '@/types';
import { apiCallApi, getApiCallErrorMessage } from '@/services/api';
import { normalizeAuthIndex } from '@/utils/authIndex';
import {
  createStatusError,
  formatQuotaResetTime,
  isDisabledAuthFile,
  resolveAuthProvider,
} from '@/utils/quota';
import { buildCursorQuotaData } from '@/utils/quota/cursor';
import type { QuotaConfig } from './quotaConfigs';
import styles from '@/pages/QuotaPage.module.scss';

export const CURSOR_CONFIG: QuotaConfig<CursorQuotaState, CursorQuotaData> = {
  type: 'cursor',
  i18nPrefix: 'cursor_quota',
  cardIdleMessageKey: 'quota_management.card_idle_hint',
  filterFn: (file) => resolveAuthProvider(file) === 'cursor' && !isDisabledAuthFile(file),
  fetchQuota: async (file, t) => {
    const authIndex = normalizeAuthIndex(file.auth_index ?? file.authIndex);
    if (!authIndex) throw new Error(t('cursor_quota.missing_auth_index'));

    const header = {
      Cookie: `WorkosCursorSessionToken=${encodeURIComponent(`${file.cursor_user_id}::`)}$TOKEN$`,
      Accept: 'application/json',
    };
    const [usage, profile] = await Promise.all(
      ['https://cursor.com/api/usage-summary', 'https://cursor.com/api/auth/me'].map(
        async (url) => {
          const result = await apiCallApi.request({ authIndex, method: 'GET', url, header });
          if (result.statusCode < 200 || result.statusCode >= 300) {
            throw createStatusError(getApiCallErrorMessage(result), result.statusCode);
          }
          if (!result.body || typeof result.body !== 'object') {
            throw new Error(t('cursor_quota.empty_data'));
          }
          return result.body;
        }
      )
    );
    return buildCursorQuotaData(usage as CursorUsagePayload, profile as { email?: string });
  },
  storeSelector: (state) => state.cursorQuota,
  storeSetter: 'setCursorQuota',
  buildLoadingState: () => ({ status: 'loading', data: null }),
  buildSuccessState: (data) => ({ status: 'success', data }),
  buildErrorState: (error, errorStatus) => ({ status: 'error', data: null, error, errorStatus }),
  cardClassName: styles.cursorCard,
  controlsClassName: styles.cursorControls,
  controlClassName: styles.cursorControl,
  gridClassName: styles.cursorGrid,
  renderQuotaItems: (quota, t, { styles: styleMap, QuotaProgressBar }) => {
    const data = quota.data;
    if (!data) return <div className={styleMap.quotaMessage}>{t('cursor_quota.empty_data')}</div>;

    const planLabel = data.planType === 'pro_plus' ? 'Pro+' : data.planType?.replace(/_/g, ' ');
    return (
      <>
        {data.email && (
          <div className={styleMap.codexPlan}>
            <span className={styleMap.codexPlanLabel}>{t('cursor_quota.account_label')}</span>
            <span className={styleMap.cursorAccount}>{data.email}</span>
          </div>
        )}
        {planLabel && (
          <div className={styleMap.codexPlan}>
            <span className={styleMap.codexPlanLabel}>{t('cursor_quota.plan_label')}</span>
            <span className={styleMap.codexPlanValue}>{planLabel}</span>
          </div>
        )}
        {data.windows.map((window) => {
          const remaining =
            window.usedPercent === null
              ? null
              : Math.max(0, Math.min(100, 100 - window.usedPercent));
          return (
            <div key={window.id} className={styleMap.quotaRow}>
              <div className={styleMap.quotaRowHeader}>
                <span className={styleMap.quotaModel}>{t(`cursor_quota.${window.id}`)}</span>
                <span className={styleMap.quotaPercent}>
                  {remaining === null
                    ? '--'
                    : t('cursor_quota.remaining', { percent: Math.round(remaining) })}
                </span>
              </div>
              <QuotaProgressBar percent={remaining} highThreshold={70} mediumThreshold={30} />
            </div>
          );
        })}
        <div className={styleMap.quotaReset}>
          {t('cursor_quota.reset_at', { time: formatQuotaResetTime(data.billingCycleEnd) })}
        </div>
        {data.onDemandEnabled !== null && (
          <div className={styleMap.codexPlan}>
            <span className={styleMap.codexPlanLabel}>{t('cursor_quota.on_demand_label')}</span>
            <span className={styleMap.codexPlanValue}>
              {t(`cursor_quota.on_demand_${data.onDemandEnabled ? 'enabled' : 'disabled'}`)}
            </span>
          </div>
        )}
      </>
    );
  },
};
