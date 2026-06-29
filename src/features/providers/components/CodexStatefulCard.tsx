import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { IconCheck, IconLoader2, IconRefreshCw } from '@/components/ui/icons';
import { authFilesApi, configApi } from '@/services/api';
import { useNotificationStore } from '@/stores';
import type { AuthFileItem, CodexStatefulConfig } from '@/types';
import { isCodexFile } from '@/utils/quota/validators';
import styles from './CodexStatefulCard.module.scss';

const DEFAULT_CODEX_STATEFUL: CodexStatefulConfig = {
  enabled: false,
  activeAuthId: '',
  activeAuthLabel: '',
  preservePreviousResponseId: true,
  disableAutoFailover: true,
};

const authFileId = (file: AuthFileItem) => String(file.id ?? file.name ?? '').trim();

const authFileDisplayName = (file: AuthFileItem) => {
  const label = String(file.label ?? '').trim();
  const name = String(file.name ?? '').trim();
  const id = authFileId(file);
  const index = String(file.authIndex ?? file['auth_index'] ?? '').trim();
  const primary = label || name || id;
  return index ? `${primary} / ${index}` : primary;
};

interface CodexStatefulCardProps {
  connected: boolean;
}

export function CodexStatefulCard({ connected }: CodexStatefulCardProps) {
  const { t } = useTranslation();
  const { showNotification } = useNotificationStore();
  const [stateful, setStateful] = useState<CodexStatefulConfig>(DEFAULT_CODEX_STATEFUL);
  const [authFiles, setAuthFiles] = useState<AuthFileItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    if (!connected) return;
    setLoading(true);
    try {
      const [statefulResult, authFilesResult] = await Promise.allSettled([
        configApi.getCodexStateful(),
        authFilesApi.list(),
      ]);
      if (statefulResult.status === 'fulfilled') {
        setStateful({ ...DEFAULT_CODEX_STATEFUL, ...statefulResult.value });
      } else {
        throw statefulResult.reason;
      }
      if (authFilesResult.status === 'fulfilled') {
        setAuthFiles(authFilesResult.value.files.filter(isCodexFile));
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      showNotification(`${t('providersPage.stateful.loadFailed')}: ${msg}`, 'error');
    } finally {
      setLoading(false);
    }
  }, [connected, showNotification, t]);

  useEffect(() => {
    if (!connected) {
      setAuthFiles([]);
      setStateful(DEFAULT_CODEX_STATEFUL);
      return;
    }
    void load();
  }, [connected, load]);

  const selectedLabel = useMemo(() => {
    const selected = authFiles.find((file) => authFileId(file) === stateful.activeAuthId);
    return selected ? authFileDisplayName(selected) : stateful.activeAuthLabel || '';
  }, [authFiles, stateful.activeAuthId, stateful.activeAuthLabel]);

  const updateDraft = useCallback((patch: Partial<CodexStatefulConfig>) => {
    setStateful((prev) => ({ ...DEFAULT_CODEX_STATEFUL, ...prev, ...patch }));
  }, []);

  const save = useCallback(async () => {
    const next = {
      ...DEFAULT_CODEX_STATEFUL,
      ...stateful,
      activeAuthLabel: selectedLabel,
    };
    if (next.enabled && !next.activeAuthId.trim() && !next.activeAuthLabel?.trim()) {
      showNotification(t('providersPage.stateful.activeRequired'), 'warning');
      return;
    }

    setSaving(true);
    try {
      await configApi.updateCodexStateful(next);
      setStateful(next);
      showNotification(t('providersPage.stateful.saved'), 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      showNotification(`${t('providersPage.stateful.saveFailed')}: ${msg}`, 'error');
    } finally {
      setSaving(false);
    }
  }, [selectedLabel, showNotification, stateful, t]);

  const disabled = loading || saving || !connected;
  const saveDisabled = disabled || (stateful.enabled && !stateful.activeAuthId.trim());

  return (
    <section className={styles.card}>
      <div className={styles.header}>
        <div className={styles.titleArea}>
          <h2 className={styles.title}>{t('providersPage.stateful.title')}</h2>
          <p className={styles.description}>{t('providersPage.stateful.description')}</p>
        </div>
        <label className={styles.switch}>
          <input
            type="checkbox"
            checked={stateful.enabled}
            onChange={(event) => updateDraft({ enabled: event.target.checked })}
            disabled={disabled}
          />
          <span>{t('providersPage.stateful.enable')}</span>
        </label>
      </div>

      <div className={styles.grid}>
        <label className={styles.field}>
          <span>{t('providersPage.stateful.activeCredential')}</span>
          <select
            value={stateful.activeAuthId}
            onChange={(event) => updateDraft({ activeAuthId: event.target.value })}
            disabled={disabled}
          >
            <option value="">{t('providersPage.stateful.selectCredential')}</option>
            {authFiles.map((file) => {
              const id = authFileId(file);
              if (!id) return null;
              return (
                <option key={id} value={id}>
                  {authFileDisplayName(file)}
                </option>
              );
            })}
          </select>
        </label>

        <label className={styles.checkbox}>
          <input
            type="checkbox"
            checked={stateful.preservePreviousResponseId}
            onChange={(event) => updateDraft({ preservePreviousResponseId: event.target.checked })}
            disabled={disabled}
          />
          <span>{t('providersPage.stateful.preservePreviousResponseId')}</span>
        </label>

        <label className={styles.checkbox}>
          <input
            type="checkbox"
            checked={stateful.disableAutoFailover}
            onChange={(event) => updateDraft({ disableAutoFailover: event.target.checked })}
            disabled={disabled}
          />
          <span>{t('providersPage.stateful.disableAutoFailover')}</span>
        </label>
      </div>

      <div className={styles.footer}>
        <p>{t('providersPage.stateful.warning')}</p>
        <div className={styles.actions}>
          <button type="button" className={styles.button} onClick={() => void load()} disabled={disabled}>
            <span className={`${styles.icon} ${loading ? styles.spin : ''}`.trim()}>
              {loading ? <IconLoader2 size={16} /> : <IconRefreshCw size={16} />}
            </span>
            <span>
              {loading ? t('providersPage.actions.syncing') : t('providersPage.actions.refresh')}
            </span>
          </button>
          <button
            type="button"
            className={`${styles.button} ${styles.primaryButton}`.trim()}
            onClick={() => void save()}
            disabled={saveDisabled}
          >
            <span className={`${styles.icon} ${saving ? styles.spin : ''}`.trim()}>
              {saving ? <IconLoader2 size={16} /> : <IconCheck size={16} />}
            </span>
            <span>
              {saving ? t('providersPage.actions.syncing') : t('providersPage.actions.save')}
            </span>
          </button>
        </div>
      </div>
    </section>
  );
}
