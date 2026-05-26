import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { usePageTransitionLayer } from '@/components/common/PageTransitionLayer';
import { useHeaderRefresh } from '@/hooks/useHeaderRefresh';
import { Skeleton } from '@/components/ui/Skeleton';
import { authFilesApi, configApi } from '@/services/api';
import { useAuthStore, useNotificationStore } from '@/stores';
import { useProviderRecentRequests } from '@/components/providers/hooks/useProviderRecentRequests';
import { getOpenAIProviderRecentWindowStats } from '@/components/providers/utils';
import type { AuthFileItem, CodexStatefulConfig, OpenAIProviderConfig } from '@/types';
import { ProviderHeaderCard } from './components/ProviderHeaderCard';
import { ProviderCategoryList } from './components/ProviderCategoryList';
import { ProviderResourcePanel } from './components/ProviderResourcePanel';
import type { OpenAIPanelControls } from './components/ProviderResourcePanel';
import type {
  OpenAISortBy,
  SortDir,
} from './components/OpenAIBrandToolbar';
import { ProviderSheet, type ProviderSheetHandle } from './sheets/ProviderSheet';
import { useProviderWorkbench } from './useProviderWorkbench';
import type { ProviderBrand, ProviderResource } from './types';
import styles from './ProvidersWorkbenchPage.module.scss';

type SheetMode = 'detail' | 'create' | 'edit';

interface SheetState {
  open: boolean;
  brand: ProviderBrand;
  mode: SheetMode;
  resource: ProviderResource | null;
}

const DEFAULT_CODEX_STATEFUL: CodexStatefulConfig = {
  enabled: false,
  activeAuthId: '',
  activeAuthLabel: '',
  preservePreviousResponseId: true,
  disableAutoFailover: true,
};

const isCodexAuthFile = (file: AuthFileItem) => {
  const provider = String(file.provider ?? file.type ?? '').trim().toLowerCase();
  return provider === 'codex';
};

const authFileID = (file: AuthFileItem) =>
  String(file.id ?? file.name ?? '').trim();

const authFileDisplayName = (file: AuthFileItem) => {
  const label = String(file.label ?? '').trim();
  const name = String(file.name ?? '').trim();
  const id = authFileID(file);
  const index = String(file.authIndex ?? file['auth_index'] ?? '').trim();
  const primary = label || name || id;
  return index ? `${primary} · ${index}` : primary;
};

const formatDateTime = (iso: string, locale?: string) => {
  try {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return iso;
    return new Intl.DateTimeFormat(locale, {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(date);
  } catch {
    return iso;
  }
};

const matchesFilter = (r: ProviderResource, normalized: string): boolean => {
  if (!normalized) return true;
  const haystack = [
    r.identifier,
    r.name,
    r.authIndex,
    r.apiKeyPreview,
    r.apiKey,
    r.baseUrl,
    r.proxyUrl,
    r.prefix,
  ]
    .filter(Boolean)
    .map((v) => String(v).toLowerCase());
  return haystack.some((v) => v.includes(normalized));
};

export function ProvidersWorkbenchPage() {
  const { t, i18n } = useTranslation();
  const connectionStatus = useAuthStore((s) => s.connectionStatus);
  const { showNotification, showConfirmation } = useNotificationStore();

  const pageTransitionLayer = usePageTransitionLayer();
  const isCurrentLayer = pageTransitionLayer ? pageTransitionLayer.status === 'current' : true;

  const workbench = useProviderWorkbench();
  const [activeBrand, setActiveBrand] = useState<ProviderBrand>('gemini');
  const [codexStateful, setCodexStateful] = useState<CodexStatefulConfig>(DEFAULT_CODEX_STATEFUL);
  const [codexAuthFiles, setCodexAuthFiles] = useState<AuthFileItem[]>([]);
  const [codexStatefulLoading, setCodexStatefulLoading] = useState(false);
  const [codexStatefulSaving, setCodexStatefulSaving] = useState(false);
  const [filter, setFilter] = useState('');
  const [openaiSortBy, setOpenaiSortBy] = useState<OpenAISortBy>('name');
  const [openaiSortDir, setOpenaiSortDir] = useState<SortDir>('asc');
  const [openaiSelectedModels, setOpenaiSelectedModels] = useState<Set<string>>(
    () => new Set()
  );
  const [sheetState, setSheetState] = useState<SheetState>({
    open: false,
    brand: 'gemini',
    mode: 'detail',
    resource: null,
  });
  const sheetRef = useRef<ProviderSheetHandle>(null);

  const connected = connectionStatus === 'connected';
  const { usageByProvider, refreshRecentRequests } = useProviderRecentRequests({
    enabled: connected,
  });

  const handleRefresh = useCallback(async () => {
    await Promise.allSettled([
      workbench.refetch(),
      refreshRecentRequests().catch(() => undefined),
    ]);
  }, [refreshRecentRequests, workbench]);

  useHeaderRefresh(handleRefresh, isCurrentLayer);

  const loadCodexStatefulSettings = useCallback(async () => {
    if (!connected) return;
    setCodexStatefulLoading(true);
    try {
      const [statefulResult, authFilesResult] = await Promise.allSettled([
        configApi.getCodexStateful(),
        authFilesApi.list(),
      ]);
      if (statefulResult.status === 'fulfilled') {
        setCodexStateful({ ...DEFAULT_CODEX_STATEFUL, ...statefulResult.value });
      } else {
        throw statefulResult.reason;
      }
      if (authFilesResult.status === 'fulfilled') {
        setCodexAuthFiles(authFilesResult.value.files.filter(isCodexAuthFile));
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      showNotification(`${t('providersPage.stateful.loadFailed')}: ${msg}`, 'error');
    } finally {
      setCodexStatefulLoading(false);
    }
  }, [connected, showNotification, t]);

  useEffect(() => {
    if (!connected || activeBrand !== 'codex') return;
    void loadCodexStatefulSettings();
  }, [activeBrand, connected, loadCodexStatefulSettings]);

  const updateCodexStatefulDraft = useCallback((patch: Partial<CodexStatefulConfig>) => {
    setCodexStateful((prev) => ({ ...DEFAULT_CODEX_STATEFUL, ...prev, ...patch }));
  }, []);

  const saveCodexStatefulSettings = useCallback(async () => {
    const next = { ...DEFAULT_CODEX_STATEFUL, ...codexStateful };
    if (next.enabled && !next.activeAuthId.trim() && !next.activeAuthLabel?.trim()) {
      showNotification(t('providersPage.stateful.activeRequired'), 'warning');
      return;
    }
    setCodexStatefulSaving(true);
    try {
      await configApi.updateCodexStateful(next);
      setCodexStateful(next);
      showNotification(t('providersPage.stateful.saved'), 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      showNotification(`${t('providersPage.stateful.saveFailed')}: ${msg}`, 'error');
    } finally {
      setCodexStatefulSaving(false);
    }
  }, [codexStateful, showNotification, t]);

  const disableMutations = connectionStatus !== 'connected' || workbench.mutating;

  const groups = useMemo(() => workbench.snapshot?.groups ?? [], [workbench.snapshot]);
  const activeGroup =
    groups.find((g) => g.id === activeBrand) ?? groups[0] ?? null;

  const filteredResources = useMemo(() => {
    if (!activeGroup) return [];
    const normalized = filter.trim().toLowerCase();
    return activeGroup.resources.filter((r) => matchesFilter(r, normalized));
  }, [activeGroup, filter]);

  const isOpenAI = activeGroup?.id === 'openaiCompatibility';

  const availableOpenaiModels = useMemo(() => {
    if (!isOpenAI || !activeGroup) return [];
    const seen = new Set<string>();
    activeGroup.resources.forEach((r) => {
      const cfg = r.raw as OpenAIProviderConfig;
      cfg.models?.forEach((m) => {
        const name = (m.name ?? '').trim();
        if (name) seen.add(name);
      });
    });
    return Array.from(seen).sort();
  }, [activeGroup, isOpenAI]);

  const visibleResources = useMemo(() => {
    if (!isOpenAI) return filteredResources;

    let arr = filteredResources;
    if (openaiSelectedModels.size > 0) {
      arr = arr.filter((r) => {
        const cfg = r.raw as OpenAIProviderConfig;
        return Boolean(
          cfg.models?.some((m) => openaiSelectedModels.has((m.name ?? '').trim()))
        );
      });
    }

    const sorted = [...arr].sort((a, b) => {
      let diff = 0;
      if (openaiSortBy === 'name') {
        const an = (a.name ?? a.identifier ?? '').toLowerCase();
        const bn = (b.name ?? b.identifier ?? '').toLowerCase();
        diff = an.localeCompare(bn);
      } else if (openaiSortBy === 'priority') {
        const ap = (a.raw as OpenAIProviderConfig).priority ?? 0;
        const bp = (b.raw as OpenAIProviderConfig).priority ?? 0;
        diff = ap - bp;
      } else {
        const aStats = getOpenAIProviderRecentWindowStats(
          a.raw as OpenAIProviderConfig,
          usageByProvider
        );
        const bStats = getOpenAIProviderRecentWindowStats(
          b.raw as OpenAIProviderConfig,
          usageByProvider
        );
        diff = aStats.success - bStats.success;
      }
      return openaiSortDir === 'asc' ? diff : -diff;
    });

    return sorted;
  }, [
    filteredResources,
    isOpenAI,
    openaiSelectedModels,
    openaiSortBy,
    openaiSortDir,
    usageByProvider,
  ]);

  const openaiControls = useMemo<OpenAIPanelControls | undefined>(() => {
    if (!isOpenAI) return undefined;
    return {
      sortBy: openaiSortBy,
      sortDir: openaiSortDir,
      onSortBy: setOpenaiSortBy,
      onSortDir: setOpenaiSortDir,
      availableModels: availableOpenaiModels,
      selectedModels: openaiSelectedModels,
      onSelectedModelsChange: setOpenaiSelectedModels,
    };
  }, [
    availableOpenaiModels,
    isOpenAI,
    openaiSelectedModels,
    openaiSortBy,
    openaiSortDir,
  ]);

  const totalResources = useMemo(
    () =>
      groups.reduce(
        (sum, g) => sum + g.resources.filter((r) => !r.flags.isPlaceholder).length,
        0
      ),
    [groups]
  );

  const totalActive = useMemo(
    () =>
      groups.reduce(
        (sum, g) =>
          sum +
          g.resources.filter((r) => !r.disabled && !r.flags.isPlaceholder).length,
        0
      ),
    [groups]
  );

  const providerFamilies = useMemo(
    () =>
      groups.filter(
        (g) => g.resources.some((r) => !r.flags.isPlaceholder)
      ).length,
    [groups]
  );

  const updatedAtLabel = workbench.snapshot
    ? formatDateTime(workbench.snapshot.fetchedAt, i18n.language)
    : t('providersPage.modelCatalog.notLoaded');

  const openCreate = useCallback(() => {
    const brand = activeBrand;
    if (brand === 'ampcode') {
      // ampcode 走单例编辑
      const r =
        groups.find((g) => g.id === 'ampcode')?.resources[0] ?? null;
      setSheetState({ open: true, brand: 'ampcode', mode: 'edit', resource: r });
    } else {
      setSheetState({ open: true, brand, mode: 'create', resource: null });
    }
  }, [activeBrand, groups]);

  const openView = useCallback((resource: ProviderResource) => {
    setSheetState({
      open: true,
      brand: resource.brand,
      mode: 'detail',
      resource,
    });
  }, []);

  const openEdit = useCallback((resource: ProviderResource) => {
    setSheetState({
      open: true,
      brand: resource.brand,
      mode: 'edit',
      resource,
    });
  }, []);

  const closeSheet = useCallback(() => {
    setSheetState((s) => ({ ...s, open: false }));
  }, []);

  const handleDelete = useCallback(
    (resource: ProviderResource) => {
      const isAmpcode = resource.brand === 'ampcode';
      const name =
        resource.name ?? resource.apiKeyPreview ?? resource.identifier ?? '';
      showConfirmation({
        title: isAmpcode
          ? t('providersPage.delete.ampcodeTitle')
          : t('providersPage.delete.title'),
        message: isAmpcode
          ? t('providersPage.delete.ampcodeConfirm')
          : t('providersPage.delete.confirm', { name }),
        variant: 'danger',
        confirmText: isAmpcode
          ? t('providersPage.actions.clear')
          : t('providersPage.actions.delete'),
        onConfirm: async () => {
          try {
            await workbench.deleteProvider(resource);
            showNotification(t('providersPage.toast.deleted'), 'success');
          } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            showNotification(`${t('notification.delete_failed')}: ${msg}`, 'error');
          }
        },
      });
    },
    [showConfirmation, showNotification, t, workbench]
  );

  const handleToggleDisabled = useCallback(
    async (resource: ProviderResource, disabled: boolean) => {
      try {
        await workbench.toggleDisabled(resource, disabled);
        showNotification(
          disabled
            ? t('providersPage.toast.disabled')
            : t('providersPage.toast.enabled'),
          'success'
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        showNotification(
          `${t('providersPage.toast.toggleFailed')}: ${msg}`,
          'error'
        );
      }
    },
    [showNotification, t, workbench]
  );

  const handleCreated = useCallback(() => {
    showNotification(t('providersPage.toast.created'), 'success');
    closeSheet();
  }, [closeSheet, showNotification, t]);

  const handleUpdated = useCallback(() => {
    showNotification(t('providersPage.toast.updated'), 'success');
    closeSheet();
  }, [closeSheet, showNotification, t]);

  // 加载状态
  if (!workbench.snapshot && workbench.isPending) {
    return (
      <div className={styles.page}>
        <Skeleton height={120} />
        <div className={styles.layout}>
          <Skeleton height={420} />
          <Skeleton height={420} />
        </div>
      </div>
    );
  }

  if (!activeGroup) {
    return (
      <div className={styles.page}>
        <ProviderHeaderCard
          totalActive={0}
          totalResources={0}
          providerFamilies={0}
          updatedAtLabel={updatedAtLabel}
          isFetching={workbench.isFetching}
          onRefresh={() => void handleRefresh()}
          onNew={() => {}}
          isNewDisabled
        />
      </div>
    );
  }

  const ampcodeBrandActive = activeBrand === 'ampcode';

  return (
    <div className={styles.page}>
      <ProviderHeaderCard
        totalActive={totalActive}
        totalResources={totalResources}
        providerFamilies={providerFamilies}
        updatedAtLabel={updatedAtLabel}
        issueCount={workbench.snapshot?.issues.length ?? 0}
        isFetching={workbench.isFetching}
        isNewDisabled={disableMutations && !ampcodeBrandActive}
        newLabel={
          ampcodeBrandActive
            ? t('providersPage.actions.edit')
            : t('providersPage.actions.new')
        }
        onRefresh={() => void handleRefresh()}
        onNew={openCreate}
      />

      {activeGroup.id === 'codex' && (
        <section className={styles.statefulCard}>
          <div className={styles.statefulHeader}>
            <div>
              <h2>{t('providersPage.stateful.title')}</h2>
              <p>{t('providersPage.stateful.description')}</p>
            </div>
            <label className={styles.statefulSwitch}>
              <input
                type="checkbox"
                checked={codexStateful.enabled}
                onChange={(event) => updateCodexStatefulDraft({ enabled: event.target.checked })}
                disabled={codexStatefulLoading || codexStatefulSaving || !connected}
              />
              <span>{t('providersPage.stateful.enable')}</span>
            </label>
          </div>

          <div className={styles.statefulGrid}>
            <label className={styles.statefulField}>
              <span>{t('providersPage.stateful.activeCredential')}</span>
              <select
                value={codexStateful.activeAuthId}
                onChange={(event) => updateCodexStatefulDraft({ activeAuthId: event.target.value, activeAuthLabel: '' })}
                disabled={codexStatefulLoading || codexStatefulSaving || !connected}
              >
                <option value="">{t('providersPage.stateful.selectCredential')}</option>
                {codexAuthFiles.map((file) => {
                  const id = authFileID(file);
                  if (!id) return null;
                  return (
                    <option key={id} value={id}>
                      {authFileDisplayName(file)}
                    </option>
                  );
                })}
              </select>
            </label>

            <label className={styles.statefulCheckbox}>
              <input
                type="checkbox"
                checked={codexStateful.preservePreviousResponseId}
                onChange={(event) => updateCodexStatefulDraft({ preservePreviousResponseId: event.target.checked })}
                disabled={codexStatefulLoading || codexStatefulSaving || !connected}
              />
              <span>{t('providersPage.stateful.preservePreviousResponseId')}</span>
            </label>

            <label className={styles.statefulCheckbox}>
              <input
                type="checkbox"
                checked={codexStateful.disableAutoFailover}
                onChange={(event) => updateCodexStatefulDraft({ disableAutoFailover: event.target.checked })}
                disabled={codexStatefulLoading || codexStatefulSaving || !connected}
              />
              <span>{t('providersPage.stateful.disableAutoFailover')}</span>
            </label>
          </div>

          <div className={styles.statefulFooter}>
            <p>{t('providersPage.stateful.warning')}</p>
            <div className={styles.statefulActions}>
              <button
                type="button"
                onClick={() => void loadCodexStatefulSettings()}
                disabled={codexStatefulLoading || codexStatefulSaving || !connected}
              >
                {codexStatefulLoading ? t('providersPage.actions.syncing') : t('providersPage.actions.refresh')}
              </button>
              <button
                type="button"
                className={styles.primaryButton}
                onClick={() => void saveCodexStatefulSettings()}
                disabled={
                  codexStatefulSaving ||
                  codexStatefulLoading ||
                  !connected ||
                  (codexStateful.enabled && !codexStateful.activeAuthId.trim())
                }
              >
                {codexStatefulSaving ? t('providersPage.actions.syncing') : t('providersPage.actions.save')}
              </button>
            </div>
          </div>
        </section>
      )}

      <div className={styles.layout}>
        <ProviderCategoryList
          groups={groups}
          activeBrand={activeGroup.id}
          onSelect={(brand) => {
            const isSwitching = sheetState.open && sheetState.brand !== brand;
            const proceed = isSwitching && sheetRef.current
              ? sheetRef.current.confirmDiscardIfDirty()
              : Promise.resolve(true);
            void proceed.then((ok) => {
              if (!ok) return;
              setActiveBrand(brand);
              setFilter('');
              setOpenaiSelectedModels(new Set());
              if (isSwitching) {
                closeSheet();
              }
            });
          }}
        />
        <ProviderResourcePanel
          group={activeGroup}
          filter={filter}
          onFilterChange={setFilter}
          filteredResources={visibleResources}
          selectedId={sheetState.open ? sheetState.resource?.id ?? null : null}
          disableMutations={disableMutations}
          usageByProvider={usageByProvider}
          openaiControls={openaiControls}
          onView={openView}
          onEdit={openEdit}
          onDelete={handleDelete}
          onToggleDisabled={handleToggleDisabled}
          onCreate={openCreate}
        />
      </div>

      <ProviderSheet
        ref={sheetRef}
        state={sheetState}
        onClose={closeSheet}
        onSwitchToEdit={() => {
          setSheetState((s) =>
            s.resource ? { ...s, mode: 'edit' } : s
          );
        }}
        workbench={workbench}
        onCreated={handleCreated}
        onUpdated={handleUpdated}
        usageByProvider={usageByProvider}
      />
    </div>
  );
}
