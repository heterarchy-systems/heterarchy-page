import {
  useCallback,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type ReactElement,
  type SubmitEvent,
} from 'react';
import { DEFAULT_GATEWAY_URL } from '../../../shared/ipc';
import { useTranslation } from 'react-i18next';
import type {
  CliEngine,
  CreateProfileRequest,
  ExecutionPreference,
  OrganizationLedgerSnapshot,
} from '../../api/types';
import {
  AntigravityBadgeIcon,
  ClaudeBadgeIcon,
  CheckIcon,
  CloseIcon,
  CodexBadgeIcon,
  ProfilesIcon,
} from '../icons/MonolineIcons';
import { isRetiredBenchmarkModelId } from '../../config/modelCatalog';
import { TW_CARD, TW_INPUT } from '../../styles/twTokens';
import type { AgentProfileView } from '../types/uiModels';
import { TeamBuilderForm } from './TeamBuilderForm';

export interface AgentProfileViewItem extends AgentProfileView {
  readonly executionPreference?: ExecutionPreference | null | undefined;
}

export interface AgentProfilesViewProps {
  readonly profiles: readonly AgentProfileViewItem[];
  readonly selectedProfileId: string | null;
  readonly isLoading: boolean;
  readonly gatewayOnline: boolean;
  readonly gatewayUrl?: string | undefined;
  readonly errorMessage: string | null;
  readonly onSelectProfile: (profileId: string) => void;
  readonly onRefreshProfiles: () => void;
  readonly onCreateProfile?: ((req: CreateProfileRequest) => void | Promise<void>) | undefined;
  readonly onRetireProfile?: ((profileId: string, revision: number) => void | Promise<void>) | undefined;
  readonly onRetireProfiles?:
    | ((
        targets: readonly { readonly profileId: string; readonly revision: number }[],
      ) => void | Promise<void>)
    | undefined;
  readonly onRecoverBrokerOwner?: (() => void | Promise<void>) | undefined;
  readonly organizationLedger?: OrganizationLedgerSnapshot | null | undefined;
  readonly workspaceScopeAvailable?: boolean | undefined;
  readonly onRetireTeam?:
    | ((teamId: string, expectedTeamRevision: number) => void | Promise<void>)
    | undefined;
}

type ProfilesTab = 'profiles' | 'teams';

interface ResolvedExecutionSummary {
  readonly cliEngine: CliEngine;
  readonly isExplicitPreference: boolean;
  readonly preferredModel: string;
  readonly preferredReasoning: string;
  readonly capabilities: readonly string[];
  readonly rolePromptDigestHex: string | null;
}

const FIELD_CLASS = TW_INPUT;

function CliEngineIcon({ cliEngine }: { readonly cliEngine: CliEngine }): ReactElement {
  if (cliEngine === 'agy') {
    return <AntigravityBadgeIcon className="w-3.5 h-3.5 text-[var(--link)]" />;
  }
  if (cliEngine === 'claude') {
    return <ClaudeBadgeIcon className="w-3.5 h-3.5 text-[var(--foreground)]" />;
  }
  return <CodexBadgeIcon className="w-3.5 h-3.5 text-[var(--foreground)]" />;
}

function inferCliEngine(profile: AgentProfileView): CliEngine {
  const lowerModel = (profile.preferredModel ?? '').toLowerCase();
  if (lowerModel.startsWith('agy/') || lowerModel.startsWith('gemini') || lowerModel.includes('agy')) {
    return 'agy';
  }
  if (lowerModel.startsWith('claude')) {
    return 'claude';
  }
  return 'codex';
}

function resolveExecutionSummary(profile: AgentProfileViewItem, defaultModelLabel: string): ResolvedExecutionSummary {
  const pref = profile.executionPreference ?? null;
  if (pref !== null) {
    return {
      cliEngine: pref.cliEngine,
      isExplicitPreference: true,
      preferredModel: pref.preferredModel,
      preferredReasoning: pref.preferredReasoning ?? 'default',
      capabilities: pref.capabilities.length > 0 ? pref.capabilities : profile.baseCapabilities,
      rolePromptDigestHex: pref.rolePromptDigestHex,
    };
  }
  return {
    cliEngine: inferCliEngine(profile),
    isExplicitPreference: false,
    preferredModel: profile.preferredModel ?? defaultModelLabel,
    preferredReasoning: profile.preferredReasoning ?? 'default',
    capabilities: profile.baseCapabilities,
    rolePromptDigestHex: null,
  };
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function AddProfileModal({
  onSubmit,
  onClose,
}: {
  readonly onSubmit: (req: CreateProfileRequest) => void | Promise<void>;
  readonly onClose: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const [displayName, setDisplayName] = useState('');
  const [stableName, setStableName] = useState('');
  const [stableNameEdited, setStableNameEdited] = useState(false);
  const [preferredModel, setPreferredModel] = useState('');
  const [preferredReasoning, setPreferredReasoning] = useState('');
  const [capabilities, setCapabilities] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const canSubmit = displayName.trim().length > 0 && stableName.trim().length > 0 && !isSubmitting;

  const handleSubmit = async (event: SubmitEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    if (!canSubmit) {
      return;
    }
    const trimmedPreferred = preferredModel.trim();
    if (trimmedPreferred.length > 0 && isRetiredBenchmarkModelId(trimmedPreferred)) {
      setSubmitError(t('admin.profiles.retiredModel', { model: trimmedPreferred }));
      return;
    }
    setIsSubmitting(true);
    setSubmitError(null);
    try {
      await onSubmit({
        stableName: stableName.trim(),
        displayName: displayName.trim(),
        preferredModel: trimmedPreferred.length > 0 ? trimmedPreferred : null,
        preferredReasoning: preferredReasoning.trim().length > 0 ? preferredReasoning.trim() : null,
        baseCapabilities: capabilities
          .split(',')
          .map((item) => item.trim())
          .filter((item) => item.length > 0),
      });
      onClose();
    } catch (error: unknown) {
      setSubmitError(errorText(error));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4">
      <form
        role="dialog"
        aria-modal="true"
        aria-label={t('admin.profiles.addAgent')}
        onSubmit={(event) => void handleSubmit(event)}
        className="w-full max-w-md rounded-2xl border border-[var(--border)] bg-[var(--card)] p-6 shadow-[var(--shadow-floating)] space-y-4"
      >
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-[var(--foreground)]">{t('admin.profiles.addAgent')}</h3>
          <button
            type="button"
            aria-label={t('admin.profiles.closeForm')}
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-[var(--secondary)] text-[var(--muted-foreground)]"
          >
            <CloseIcon className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-1">
          <label htmlFor="profile-display-name" className="text-xs font-medium text-[var(--foreground)]">{t('admin.profiles.displayName')}</label>
          <input
            id="profile-display-name"
            type="text"
            value={displayName}
            onChange={(event) => {
              setDisplayName(event.target.value);
              if (!stableNameEdited) {
                setStableName(slugify(event.target.value));
              }
            }}
            placeholder={t('admin.profiles.displayNamePlaceholder')}
            className={FIELD_CLASS}
          />
        </div>
        <div className="space-y-1">
          <label htmlFor="profile-stable-name" className="text-xs font-medium text-[var(--foreground)]">{t('admin.profiles.stableName')}</label>
          <input
            id="profile-stable-name"
            type="text"
            value={stableName}
            onChange={(event) => {
              setStableName(event.target.value);
              setStableNameEdited(true);
            }}
            placeholder="sol-verifier"
            className={`${FIELD_CLASS} font-mono`}
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <label htmlFor="profile-model" className="text-xs font-medium text-[var(--foreground)]">{t('admin.profiles.preferredModel')}</label>
            <input
              id="profile-model"
              type="text"
              value={preferredModel}
              onChange={(event) => {
                setPreferredModel(event.target.value);
              }}
              placeholder={t('admin.profiles.preferredModelPlaceholder')}
              className={`${FIELD_CLASS} font-mono`}
            />
          </div>
          <div className="space-y-1">
            <label htmlFor="profile-reasoning" className="text-xs font-medium text-[var(--foreground)]">{t('admin.profiles.reasoning')}</label>
            <input
              id="profile-reasoning"
              type="text"
              value={preferredReasoning}
              onChange={(event) => {
                setPreferredReasoning(event.target.value);
              }}
              placeholder={t('admin.profiles.reasoningPlaceholder')}
              className={`${FIELD_CLASS} font-mono`}
            />
          </div>
        </div>
        <div className="space-y-1">
          <label htmlFor="profile-capabilities" className="text-xs font-medium text-[var(--foreground)]">{t('admin.profiles.capabilities')}</label>
          <input
            id="profile-capabilities"
            type="text"
            value={capabilities}
            onChange={(event) => {
              setCapabilities(event.target.value);
            }}
            placeholder="read-only, contract-audit"
            className={`${FIELD_CLASS} font-mono`}
          />
        </div>

        {submitError !== null ? (
          <div
            role="alert"
            className="px-3.5 py-2.5 rounded-xl border border-[var(--error)]/30 bg-[var(--error-soft)] text-xs text-[var(--error)]"
          >
            {submitError}
          </div>
        ) : null}

        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded-full border border-[var(--card-border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-xs font-medium text-[var(--foreground)]"
          >
            {t('common.cancel')}
          </button>
          <button
            type="submit"
            disabled={!canSubmit}
            className="px-3.5 py-1.5 rounded-full bg-[var(--foreground)] text-[var(--background)] text-xs font-medium hover:opacity-90 disabled:opacity-45"
          >
            {isSubmitting ? t('admin.profiles.adding') : t('admin.profiles.register')}
          </button>
        </div>
      </form>
    </div>
  );
}

/** Agent Profiles directory wired to GET /orchestrations/profiles. */
export function AgentProfilesView({
  profiles,
  selectedProfileId,
  isLoading,
  gatewayOnline,
  gatewayUrl = DEFAULT_GATEWAY_URL,
  errorMessage,
  onSelectProfile,
  onRefreshProfiles,
  onCreateProfile,
  onRetireProfile,
  onRetireProfiles,
  onRecoverBrokerOwner,
  organizationLedger = null,
  workspaceScopeAvailable = false,
  onRetireTeam,
}: AgentProfilesViewProps): ReactElement {
  const { t } = useTranslation();
  const [tab, setTab] = useState<ProfilesTab>('profiles');
  const [addOpen, setAddOpen] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(() => new Set());
  const [isBulkRetiring, setIsBulkRetiring] = useState(false);
  const [isRecoveringOwner, setIsRecoveringOwner] = useState(false);
  const lastClickedIndexRef = useRef<number | null>(null);

  const visibleProfiles = useMemo(
    () => profiles.filter((profile) => profile.lifecycleState.toLowerCase() !== 'retired'),
    [profiles],
  );
  const canDeleteProfiles = onRetireProfiles !== undefined || onRetireProfile !== undefined;
  const visibleProfileIds = useMemo(
    () => visibleProfiles.map((profile) => profile.profileId),
    [visibleProfiles],
  );
  const effectiveSelectedIds = useMemo(
    () => visibleProfileIds.filter((id) => selectedIds.has(id)),
    [visibleProfileIds, selectedIds],
  );
  const allVisibleSelected =
    visibleProfileIds.length > 0 && effectiveSelectedIds.length === visibleProfileIds.length;

  const exitSelectMode = useCallback((): void => {
    setSelectMode(false);
    setSelectedIds(new Set());
    lastClickedIndexRef.current = null;
  }, []);

  const handleToggleSelectMode = useCallback((): void => {
    if (selectMode) {
      exitSelectMode();
      return;
    }
    setSelectedIds(new Set());
    lastClickedIndexRef.current = null;
    setSelectMode(true);
  }, [selectMode, exitSelectMode]);

  const handleToggleProfileChecked = useCallback(
    (profileId: string, index: number, shiftKey: boolean): void => {
      const previousAnchor = lastClickedIndexRef.current;
      lastClickedIndexRef.current = index;
      setSelectedIds((prev) => {
        const next = new Set(prev);
        if (
          shiftKey &&
          previousAnchor !== null &&
          previousAnchor >= 0 &&
          previousAnchor < visibleProfileIds.length
        ) {
          const start = Math.min(previousAnchor, index);
          const end = Math.max(previousAnchor, index);
          const targetChecked = !prev.has(profileId);
          for (let cursor = start; cursor <= end; cursor += 1) {
            const candidateId = visibleProfileIds[cursor];
            if (candidateId === undefined) {
              continue;
            }
            if (targetChecked) {
              next.add(candidateId);
            } else {
              next.delete(candidateId);
            }
          }
        } else if (next.has(profileId)) {
          next.delete(profileId);
        } else {
          next.add(profileId);
        }
        return next;
      });
    },
    [visibleProfileIds],
  );

  const handleToggleSelectAll = useCallback((): void => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        for (const id of visibleProfileIds) {
          next.delete(id);
        }
      } else {
        for (const id of visibleProfileIds) {
          next.add(id);
        }
      }
      return next;
    });
  }, [allVisibleSelected, visibleProfileIds]);

  const handleBulkRetire = async (): Promise<void> => {
    if (effectiveSelectedIds.length === 0 || isBulkRetiring) {
      return;
    }
    const selectedSet = new Set(effectiveSelectedIds);
    const targets = visibleProfiles
      .filter((p) => selectedSet.has(p.profileId))
      .map((p) => ({ profileId: p.profileId, revision: p.revision }));
    if (targets.length === 0) {
      return;
    }
    setIsBulkRetiring(true);
    setActionError(null);
    try {
      if (onRetireProfiles !== undefined) {
        await onRetireProfiles(targets);
      } else if (onRetireProfile !== undefined) {
        for (const target of targets) {
          await onRetireProfile(target.profileId, target.revision);
        }
      }
      exitSelectMode();
    } catch (error: unknown) {
      setActionError(errorText(error));
    } finally {
      setIsBulkRetiring(false);
    }
  };

  const handleInlineRecoverOwner = async (): Promise<void> => {
    if (onRecoverBrokerOwner === undefined || isRecoveringOwner) {
      return;
    }
    setIsRecoveringOwner(true);
    setActionError(null);
    try {
      await onRecoverBrokerOwner();
      onRefreshProfiles();
    } catch (error: unknown) {
      setActionError(errorText(error));
    } finally {
      setIsRecoveringOwner(false);
    }
  };

  const guarded = async (action: () => void | Promise<void>): Promise<void> => {
    setActionError(null);
    try {
      await action();
    } catch (error: unknown) {
      setActionError(errorText(error));
    }
  };

  const combinedError = actionError ?? errorMessage;
  const isBrokerAuthorityConflict =
    combinedError !== null && combinedError.includes('Broker coordination authority');

  return (
    <section
      aria-label={t('pages.profilesAria')}
      onKeyDown={(event: KeyboardEvent<HTMLElement>) => {
        if (event.key === 'Escape' && selectMode && !isBulkRetiring) {
          event.preventDefault();
          exitSelectMode();
        }
      }}
      className="flex-1 overflow-y-auto codex-scroll px-8 py-6"
    >
      <div className="w-full space-y-5">
        <div className="flex items-start justify-between gap-4 pb-3 border-b border-[var(--card-border)]">
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-[var(--foreground)]">{t('pages.profilesTitle')}</h2>
            <p className="text-xs text-[var(--muted-foreground)]">
              {t('pages.profilesSubtitle')}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {tab === 'profiles' && canDeleteProfiles && visibleProfiles.length > 0 ? (
              <button
                type="button"
                data-testid="toggle-profile-select-mode"
                aria-pressed={selectMode}
                onClick={handleToggleSelectMode}
                className={
                  selectMode
                    ? 'px-3 py-1 rounded-full bg-[var(--secondary)] text-xs font-medium text-[var(--foreground)] transition-colors duration-150'
                    : 'px-3 py-1 rounded-full border border-[var(--card-border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-xs font-medium text-[var(--foreground)] transition-colors duration-150'
                }
              >
                {selectMode ? t('pages.profilesSelectDone') : t('pages.profilesSelectMode')}
              </button>
            ) : null}
            {onCreateProfile !== undefined ? (
              <button
                type="button"
                onClick={() => {
                  setAddOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[var(--foreground)] text-[var(--background)] text-xs font-medium hover:opacity-90 transition-opacity duration-150"
              >
                <span>{t('pages.profilesAddAgent')}</span>
              </button>
            ) : null}
            <button
              type="button"
              onClick={onRefreshProfiles}
              disabled={isLoading || !gatewayOnline}
              className="px-3 py-1 rounded-full border border-[var(--card-border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-xs font-medium text-[var(--foreground)] disabled:opacity-45 transition-colors duration-150"
            >
              {isLoading ? t('common.loading') : t('common.refresh')}
            </button>
          </div>
        </div>

        <div role="tablist" aria-label={t('admin.profiles.tabsAria')} className="flex items-center gap-1 border-b border-[var(--card-border)]">
          {(
            [
              { id: 'profiles', label: t('pages.profilesTabAgents') },
              { id: 'teams', label: t('pages.profilesTabTeams') },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={tab === item.id}
              onClick={() => {
                setTab(item.id);
              }}
              className={
                tab === item.id
                  ? 'px-3.5 py-2 text-xs font-semibold text-[var(--foreground)] border-b-2 border-[var(--foreground)] -mb-px'
                  : 'px-3.5 py-2 text-xs font-medium text-[var(--muted-foreground)] hover:text-[var(--foreground)] border-b-2 border-transparent -mb-px transition-colors duration-150'
              }
            >
              {item.label}
            </button>
          ))}
        </div>

        {errorMessage !== null ? (
          <div
            role="alert"
            className="px-3.5 py-2.5 rounded-xl border border-[var(--error)]/30 bg-[var(--error-soft)] text-xs text-[var(--error)] flex flex-wrap items-center justify-between gap-2"
          >
            <span>{errorMessage}</span>
            {isBrokerAuthorityConflict && actionError === null && onRecoverBrokerOwner !== undefined ? (
              <button
                type="button"
                data-testid="inline-recover-broker-owner-btn"
                disabled={isRecoveringOwner}
                onClick={() => {
                  void handleInlineRecoverOwner();
                }}
                className="px-2.5 py-1 rounded-lg bg-[var(--card)] border border-[var(--error)]/35 text-[11px] font-semibold text-[var(--foreground)] hover:bg-[var(--secondary)] disabled:opacity-45"
              >
                {isRecoveringOwner ? t('admin.profiles.recoveringOwner') : t('admin.profiles.recoverOwner')}
              </button>
            ) : null}
          </div>
        ) : null}
        {actionError !== null ? (
          <div
            role="alert"
            className="px-3.5 py-2.5 rounded-xl border border-[var(--error)]/30 bg-[var(--error-soft)] text-xs text-[var(--error)] flex flex-wrap items-center justify-between gap-2"
          >
            <span>{actionError}</span>
            {isBrokerAuthorityConflict && onRecoverBrokerOwner !== undefined ? (
              <button
                type="button"
                data-testid="inline-recover-broker-owner-btn"
                disabled={isRecoveringOwner}
                onClick={() => {
                  void handleInlineRecoverOwner();
                }}
                className="px-2.5 py-1 rounded-lg bg-[var(--card)] border border-[var(--error)]/35 text-[11px] font-semibold text-[var(--foreground)] hover:bg-[var(--secondary)] disabled:opacity-45"
              >
                {isRecoveringOwner ? t('admin.profiles.recoveringOwner') : t('admin.profiles.recoverOwner')}
              </button>
            ) : null}
          </div>
        ) : null}

        {tab === 'profiles' && selectMode ? (
          <div
            data-testid="profile-bulk-toolbar"
            className="rounded-xl border border-[var(--border)] bg-[var(--card)] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs"
          >
            <button
              type="button"
              role="checkbox"
              aria-checked={allVisibleSelected}
              data-testid="select-all-profiles-checkbox"
              onClick={handleToggleSelectAll}
              className="inline-flex items-center gap-2 font-medium text-[var(--foreground)] hover:opacity-80"
            >
              <span
                aria-hidden="true"
                className={
                  allVisibleSelected
                    ? 'w-3.5 h-3.5 rounded-[4px] border border-[var(--primary)] bg-[var(--primary)] text-[var(--primary-foreground)] flex items-center justify-center shrink-0'
                    : 'w-3.5 h-3.5 rounded-[4px] border border-[var(--border)] bg-[var(--card)] flex items-center justify-center shrink-0'
                }
              >
                {allVisibleSelected ? <CheckIcon className="w-2.5 h-2.5" /> : null}
              </span>
              <span>{t('common.selectAll')}</span>
              <span className="text-[11px] text-[var(--muted-foreground)] tabular-nums">
                {t('admin.profiles.selectedCount', { n: effectiveSelectedIds.length })}
              </span>
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                data-testid="cancel-profile-select-mode"
                onClick={exitSelectMode}
                disabled={isBulkRetiring}
                className="px-3 py-1 rounded-full border border-[var(--card-border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-xs font-medium text-[var(--muted-foreground)] hover:text-[var(--foreground)] disabled:opacity-45"
              >
                {t('common.cancel')}
              </button>
              <button
                type="button"
                data-testid="bulk-delete-profiles-btn"
                disabled={effectiveSelectedIds.length === 0 || isBulkRetiring}
                onClick={() => {
                  void handleBulkRetire();
                }}
                className="px-3 py-1 rounded-full bg-[var(--danger-pill-bg)] text-[var(--danger-pill-fg)] hover:bg-[var(--danger-pill-bg-hover)] text-xs font-medium disabled:opacity-45 transition-colors duration-150"
              >
                {isBulkRetiring ? t('admin.profiles.deleting') : t('admin.profiles.deleteSelected', { n: effectiveSelectedIds.length })}
              </button>
            </div>
          </div>
        ) : null}

        {tab === 'profiles' ? (
          visibleProfiles.length === 0 ? (
            <div className="rounded-2xl border border-[var(--card-border)] bg-[var(--card)] p-6 text-center space-y-2">
              <div className="w-9 h-9 mx-auto rounded-xl bg-[var(--secondary)] flex items-center justify-center text-[var(--muted-foreground)]">
                <ProfilesIcon className="w-4 h-4" />
              </div>
              <div className="text-sm font-medium text-[var(--foreground)]">
                {isLoading ? t('pages.profilesLoading') : t('pages.profilesEmpty')}
              </div>
              <p className="text-xs text-[var(--muted-foreground)]">
                {gatewayOnline
                  ? t('pages.profilesEmptyHint')
                  : t('admin.profiles.gatewayOffline', { url: gatewayUrl })}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-3">
              {visibleProfiles.map((profile, index) => {
                const isSelected = selectedProfileId === profile.profileId;
                const isChecked = selectedIds.has(profile.profileId);
                const summary = resolveExecutionSummary(profile, t('admin.profiles.defaultModel'));
                return (
                  <div
                    key={profile.profileId}
                    className={
                      (selectMode ? isChecked : isSelected)
                        ? 'p-4 rounded-2xl border border-[var(--foreground)] bg-[var(--card)] space-y-2.5 transition-colors duration-150'
                        : `${TW_CARD} p-4 hover:border-[var(--border)] space-y-2.5 transition-colors duration-150`
                    }
                  >
                    <button
                      type="button"
                      role={selectMode ? 'checkbox' : undefined}
                      aria-checked={selectMode ? isChecked : undefined}
                      data-testid={selectMode ? `select-profile-${profile.profileId}` : undefined}
                      onClick={(event: MouseEvent<HTMLButtonElement>) => {
                        if (selectMode) {
                          handleToggleProfileChecked(profile.profileId, index, event.shiftKey);
                          return;
                        }
                        onSelectProfile(profile.profileId);
                      }}
                      className="w-full text-left space-y-2.5"
                    >
                      <span className="flex items-center justify-between gap-2">
                        <span className="min-w-0 flex items-center gap-2">
                          {selectMode ? (
                            <span
                              aria-hidden="true"
                              className={
                                isChecked
                                  ? 'w-4 h-4 rounded-[4px] border border-[var(--primary)] bg-[var(--primary)] text-[var(--primary-foreground)] flex items-center justify-center shrink-0'
                                  : 'w-4 h-4 rounded-[4px] border border-[var(--border)] bg-[var(--card)] flex items-center justify-center shrink-0'
                              }
                            >
                              {isChecked ? <CheckIcon className="w-2.5 h-2.5" /> : null}
                            </span>
                          ) : null}
                          <span className="min-w-0">
                            <span className="block text-sm font-semibold text-[var(--foreground)] truncate">
                              {profile.displayName}
                            </span>
                            <span className="block font-mono text-[11px] text-[var(--muted-foreground)] truncate">
                              {`@${profile.stableName} · ${profile.providerFamily}`}
                            </span>
                          </span>
                        </span>
                        <span className="flex items-center gap-1.5 shrink-0">
                          <span className="px-2 py-0.5 rounded-lg bg-[var(--secondary)] font-mono text-[11px] text-[var(--muted-foreground)]">
                            {profile.lifecycleState}
                          </span>
                          <span className="px-2 py-0.5 rounded-lg bg-[var(--sidebar)] border border-[var(--card-border)] font-mono text-[11px] text-[var(--foreground)] tabular-nums">
                            {`r${String(profile.revision)}`}
                          </span>
                        </span>
                      </span>

                      <span
                        data-testid={`profile-exec-pref-${profile.profileId}`}
                        className="block rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)] p-2.5 space-y-2"
                      >
                        <span className="flex flex-wrap items-center justify-between gap-1.5">
                          <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold text-[var(--foreground)]">
                            <CliEngineIcon cliEngine={summary.cliEngine} />
                            <span>{`CLI: ${summary.cliEngine}`}</span>
                          </span>
                          <span
                            className={
                              summary.isExplicitPreference
                                ? 'px-2 py-0.5 rounded-full bg-[var(--link-soft)] text-[11px] font-medium text-[var(--link)]'
                                : 'px-2 py-0.5 rounded-full bg-[var(--secondary)] text-[11px] font-medium text-[var(--muted-foreground)]'
                            }
                          >
                            {summary.isExplicitPreference ? 'ExecutionPreference' : t('admin.profiles.defaultFallback')}
                          </span>
                        </span>

                        <span className="grid grid-cols-2 gap-2 text-[11px]">
                          <span className="min-w-0">
                            <span className="block text-[var(--muted-foreground)]">{t('admin.profiles.model')}</span>
                            <span className="block font-mono font-medium text-[var(--foreground)] truncate">
                              {summary.preferredModel}
                            </span>
                          </span>
                          <span className="min-w-0">
                            <span className="block text-[var(--muted-foreground)]">{t('admin.profiles.reasoningShort')}</span>
                            <span className="block font-mono font-medium text-[var(--foreground)] truncate">
                              {summary.preferredReasoning}
                            </span>
                          </span>
                        </span>

                        <span className="flex flex-wrap items-center gap-1 pt-0.5">
                          {summary.capabilities.length > 0 ? (
                            summary.capabilities.map((capability) => (
                              <span
                                key={capability}
                                className="px-1.5 py-0.5 rounded-lg bg-[var(--background)] border border-[var(--card-border)] font-mono text-[11px] text-[var(--muted-foreground)]"
                              >
                                {capability}
                              </span>
                            ))
                          ) : (
                            <span className="font-mono text-[11px] text-[var(--muted-foreground)]">{t('admin.profiles.noCapabilities')}</span>
                          )}
                          {summary.rolePromptDigestHex !== null ? (
                            <span className="ml-auto font-mono text-[11px] text-[var(--muted-foreground)]">
                              {`sha256:${summary.rolePromptDigestHex.slice(0, 8)}`}
                            </span>
                          ) : null}
                        </span>
                      </span>
                    </button>
                    {!selectMode && onRetireProfile !== undefined ? (
                      <div className="flex justify-end">
                        <button
                          type="button"
                          aria-label={t('admin.profiles.deleteAria', { name: profile.displayName })}
                          onClick={() => {
                            void guarded(() => onRetireProfile(profile.profileId, profile.revision));
                          }}
                          className="px-2.5 py-1 rounded-full border border-[var(--card-border)] text-xs font-medium text-[var(--error)] hover:bg-[var(--error-soft)] transition-colors duration-150"
                        >
                          {t('admin.profiles.delete')}
                        </button>
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )
        ) : (
          <div className="space-y-5">
            {organizationLedger === null || organizationLedger.teams.length === 0 ? (
              <div className="rounded-2xl border border-[var(--card-border)] bg-[var(--card)] p-6 text-center space-y-1">
                <div className="text-sm font-medium text-[var(--foreground)]">{t('admin.profiles.noTeams')}</div>
                <p className="text-xs text-[var(--muted-foreground)]">{t('admin.profiles.noTeamsHint')}</p>
              </div>
            ) : (
              <ul className="space-y-3">
                {organizationLedger.teams.map((entry) => (
                  <li
                    key={entry.team.teamId}
                    className="rounded-2xl border border-[var(--card-border)] bg-[var(--card)] p-4 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-0.5 min-w-0">
                        <div className="text-sm font-semibold text-[var(--foreground)] truncate">
                          {entry.team.name}
                        </div>
                        {entry.team.purpose.length > 0 ? (
                          <p className="text-xs text-[var(--muted-foreground)]">{entry.team.purpose}</p>
                        ) : null}
                        <div className="text-[11px] text-[var(--muted-foreground)]">
                          {t('admin.profiles.teamSummary', {
                            orchestrator:
                              organizationLedger.workspaceLeadership?.leaderDisplayName ??
                              t('admin.profiles.leaderPending'),
                            leader:
                              entry.leadership?.leaderDisplayName ?? t('admin.profiles.leaderPending'),
                            members: entry.activeMembers.length,
                          })}
                        </div>
                      </div>
                      {onRetireTeam !== undefined ? (
                        <button
                          type="button"
                          disabled={
                            !workspaceScopeAvailable ||
                            entry.team.state.toLowerCase() === 'retired'
                          }
                          aria-label={t('admin.profiles.deleteTeamAria', { name: entry.team.name })}
                          onClick={() => {
                            void guarded(() => onRetireTeam(entry.team.teamId, entry.team.revision));
                          }}
                          className="px-2.5 py-1 rounded-full border border-[var(--card-border)] text-xs font-medium text-[var(--error)] hover:bg-[var(--error-soft)] disabled:opacity-45 transition-colors duration-150 shrink-0"
                        >
                          {t('admin.profiles.deleteTeam')}
                        </button>
                      ) : null}
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {entry.members.map((member) => (
                        <span
                          key={member.participationId}
                          className="px-1.5 py-0.5 rounded bg-[var(--sidebar)] border border-[var(--card-border)] text-[11px] text-[var(--muted-foreground)]"
                        >
                          {member.displayName} · {member.role ?? member.state}
                        </span>
                      ))}
                    </div>
                  </li>
                ))}
              </ul>
            )}

            <section
              aria-label={t('admin.profiles.teamBuilder')}
              className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 space-y-4"
            >
              <h3 className="text-sm font-semibold text-[var(--foreground)]">{t('admin.profiles.teamBuilder')}</h3>
              <TeamBuilderForm profiles={profiles} />
            </section>
          </div>
        )}
      </div>

      {addOpen && onCreateProfile !== undefined ? (
        <AddProfileModal
          onSubmit={onCreateProfile}
          onClose={() => {
            setAddOpen(false);
          }}
        />
      ) : null}
    </section>
  );
}
