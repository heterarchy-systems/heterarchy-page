import { useEffect, useMemo, useState, type ReactElement, type SubmitEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { NativeOrganizationLedger, NativeOrganizationTeam } from '../../../api/nativeOrganizationTypes';
import type { OrganizationCollabCandidateIntent } from '../../../api/organizationCollabTypes';
import type { ComposerApprovalMode } from '../../../api/types';
import {
  TW_BTN_CANCEL_PILL,
  TW_BTN_PRIMARY,
  TW_FIELD_LABEL,
  TW_FOCUS_RING,
  TW_INPUT,
  TW_MODAL_BACKDROP,
} from '../../../styles/twTokens';
import { AlertIcon, CloseIcon, GitBranchIcon, ShieldIcon } from '../../icons/MonolineIcons';
import type { AgentProfileView } from '../../types/uiModels';
import {
  OrganizationCollabCandidateIntentBuilder,
} from './OrganizationCollabCandidateIntentBuilder';
import type { OrganizationCollabCandidateIntentClient } from './organizationCollabCandidateIntentClient';
import { describeOrganizationError, isRetiredTeam } from '../organizationLedgerUi';
import { EngineGlyph } from './OrganizationModelPill';
import { summarizeTeamModelMix } from './organizationModelBadges';
import type {
  OrganizationCollabSelectionMode,
  OrganizationMultiTeamLaunchRequest,
} from './organizationViewContracts';

export interface OrganizationCollabLaunchModalProps {
  readonly open?: boolean | undefined;
  readonly ledger: NativeOrganizationLedger;
  readonly profiles: readonly AgentProfileView[];
  readonly candidateClient?: OrganizationCollabCandidateIntentClient | undefined;
  readonly workspaceId?: string | null | undefined;
  readonly approvalMode?: ComposerApprovalMode | undefined;
  readonly busy?: boolean | undefined;
  readonly error?: string | null | undefined;
  readonly onSubmit: (request: OrganizationMultiTeamLaunchRequest) => Promise<void> | void;
  readonly onClose: () => void;
}

function defaultSelectedTeamIds(teams: readonly NativeOrganizationTeam[]): ReadonlySet<string> {
  return new Set(
    teams.filter((entry) => !isRetiredTeam(entry) && entry.members.length > 0).map((e) => e.team.teamId),
  );
}

function deriveCollabTitle(title: string, prompt: string): string {
  const trimmedTitle = title.trim();
  if (trimmedTitle.length > 0) return trimmedTitle;
  return prompt.split(/\r?\n/, 1)[0]?.slice(0, 80) ?? '';
}

function CollabTeamRow({
  entry,
  profiles,
  checked,
  disabled,
  onToggle,
}: {
  readonly entry: NativeOrganizationTeam;
  readonly profiles: readonly AgentProfileView[];
  readonly checked: boolean;
  readonly disabled: boolean;
  readonly onToggle: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const mix = summarizeTeamModelMix(entry.members, profiles);
  const hasMembers = entry.members.length > 0;
  const rowClass = checked
    ? 'bg-[var(--link-soft)]/70'
    : 'bg-[var(--secondary)]/35 hover:bg-[var(--secondary)]/55';

  return (
    <label
      title={!hasMembers ? t('organization.team.runNeedsMembers') : undefined}
      className={`flex flex-wrap items-center justify-between gap-2 rounded-xl px-3 py-2 cursor-pointer transition-colors duration-150 ${rowClass}`}
    >
      <span className="flex items-center gap-2 min-w-0">
        <input
          type="checkbox"
          checked={checked}
          disabled={disabled || !hasMembers}
          onChange={onToggle}
          className="accent-[var(--foreground)]"
        />
        <span className="text-xs font-semibold text-[var(--foreground)] truncate">{entry.team.name}</span>
        <span className="font-mono text-[11px] text-[var(--muted-foreground)] tabular-nums">
          {t('organization.team.members', { count: entry.members.length, max: entry.maxMembers })}
        </span>
      </span>
      <span className="flex flex-wrap items-center gap-1.5">
        {mix.map((chip) => (
          <span
            key={chip.engine}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--background)]/85 font-mono text-[11px] text-[var(--muted-foreground)] tabular-nums"
          >
            <EngineGlyph engine={chip.engine} />
            <span>{chip.label}</span>
          </span>
        ))}
      </span>
    </label>
  );
}

function TeamSelectionSection({
  selectionMode,
  activeTeams,
  activeTeamsWithMembersCount,
  profiles,
  selectedIds,
  busy,
  onChangeMode,
  onToggleTeam,
}: {
  readonly selectionMode: OrganizationCollabSelectionMode;
  readonly activeTeams: readonly NativeOrganizationTeam[];
  readonly activeTeamsWithMembersCount: number;
  readonly profiles: readonly AgentProfileView[];
  readonly selectedIds: ReadonlySet<string>;
  readonly busy: boolean;
  readonly onChangeMode: (mode: OrganizationCollabSelectionMode) => void;
  readonly onToggleTeam: (teamId: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  const modeOptions = [
    { id: 'CEO_AUTONOMOUS', labelKey: 'organization.collab.modeCeoAutonomous', testId: 'org-collab-mode-autonomous' },
    { id: 'EXPLICIT_TEAMS', labelKey: 'organization.collab.modeExplicitTeams', testId: 'org-collab-mode-explicit' },
  ] as const satisfies readonly {
    readonly id: OrganizationCollabSelectionMode;
    readonly labelKey: 'organization.collab.modeCeoAutonomous' | 'organization.collab.modeExplicitTeams';
    readonly testId: string;
  }[];

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className={TW_FIELD_LABEL}>{t('organization.collab.teamSelectionLabel')}</span>
        <div role="tablist" aria-label={t('organization.collab.teamSelectionLabel')} className="inline-flex items-center p-0.5 rounded-xl bg-[var(--secondary)]">
          {modeOptions.map((option) => {
            const active = selectionMode === option.id;
            const cls = active
              ? 'bg-[var(--background)] text-[var(--foreground)] font-semibold shadow-xs'
              : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)] font-medium';
            return (
              <button
                key={option.id}
                type="button"
                role="tab"
                data-testid={option.testId}
                aria-selected={active}
                disabled={busy}
                onClick={() => onChangeMode(option.id)}
                className={`px-2.5 py-1 rounded-lg text-xs transition-colors duration-150 cursor-pointer ${cls} ${TW_FOCUS_RING}`}
              >
                {t(option.labelKey)}
              </button>
            );
          })}
        </div>
      </div>

      {selectionMode === 'CEO_AUTONOMOUS' ? (
        <p
          data-testid="org-collab-autonomous-hint"
          className={`rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed ${
            activeTeamsWithMembersCount > 0
              ? 'bg-[var(--secondary)]/35 text-[var(--muted-foreground)]'
              : 'bg-[var(--warning-soft)] text-[var(--warning)]'
          }`}
        >
          {activeTeamsWithMembersCount > 0
            ? t('organization.collab.modeAutonomousHint', { count: activeTeamsWithMembersCount })
            : t('organization.collab.modeAutonomousNoTeams')}
        </p>
      ) : (
        <div data-testid="org-collab-explicit-checklist" className="space-y-2">
          <div className="space-y-1.5 max-h-44 overflow-y-auto codex-scroll">
            {activeTeams.map((entry) => (
              <CollabTeamRow
                key={entry.team.teamId}
                entry={entry}
                profiles={profiles}
                checked={selectedIds.has(entry.team.teamId)}
                disabled={busy}
                onToggle={() => onToggleTeam(entry.team.teamId)}
              />
            ))}
          </div>
          {selectedIds.size < 1 ? (
            <p className="text-[11px] text-[var(--warning)]">{t('organization.collab.launchMinTeams')}</p>
          ) : null}
        </div>
      )}
    </div>
  );
}

function CeoDelegationSwitchCard({
  enabled,
  busy,
  onToggle,
}: {
  readonly enabled: boolean;
  readonly busy: boolean;
  readonly onToggle: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const containerTone = enabled
    ? 'bg-[var(--warning-soft)]/70'
    : 'bg-[var(--secondary)]/35';
  const badgeTone = enabled
    ? 'bg-[var(--warning-soft)] text-[var(--warning)]'
    : 'bg-[var(--background)]/85 text-[var(--muted-foreground)]';

  return (
    <div className={`rounded-2xl p-3.5 space-y-2 transition-colors duration-150 ${containerTone}`}>
      <div className="flex items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <ShieldIcon className={`w-3.5 h-3.5 shrink-0 ${enabled ? 'text-[var(--warning)]' : 'text-[var(--muted-foreground)]'}`} />
          <span className="text-xs font-semibold text-[var(--foreground)]">
            {t('organization.collab.ceoDelegationLabel')}
          </span>
          <span className={`px-2 py-0.5 rounded-full text-[11px] font-medium ${badgeTone}`}>
            {t(enabled ? 'organization.collab.ceoDelegationOnBadge' : 'organization.collab.ceoDelegationOffBadge')}
          </span>
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          aria-label={t('organization.collab.ceoDelegationLabel')}
          data-testid="org-collab-ceo-delegation-switch"
          disabled={busy}
          onClick={onToggle}
          className={`relative h-6 w-10 shrink-0 cursor-pointer rounded-full transition-colors duration-150 disabled:opacity-50 ${TW_FOCUS_RING} ${
            enabled ? 'bg-[var(--warning)]' : 'bg-[var(--border)]'
          }`}
        >
          <span
            aria-hidden="true"
            className={`absolute top-1 left-1 h-4 w-4 rounded-full bg-[var(--background)] transition-transform duration-150 ${
              enabled ? 'translate-x-4' : 'translate-x-0'
            }`}
          />
        </button>
      </div>
      <p
        aria-live="polite"
        data-testid="org-collab-ceo-delegation-desc"
        className="text-[11px] leading-relaxed text-[var(--muted-foreground)]"
      >
        {t(enabled ? 'organization.collab.ceoDelegationOnDesc' : 'organization.collab.ceoDelegationOffDesc')}
      </p>
    </div>
  );
}

function McpCapabilityModeBanner({
  hasCandidates,
  approvalMode,
  ceoFullDelegation,
}: {
  readonly hasCandidates: boolean;
  readonly approvalMode: ComposerApprovalMode | undefined;
  readonly ceoFullDelegation: boolean;
}): ReactElement {
  const modeInfo = hasCandidates
    ? {
        badge: '후보 패치 격리',
        tone: 'bg-[var(--secondary)]/55 text-[var(--foreground)]',
        detail: 'Forge 후보 패치 모드에서는 MCP 도구와 로컬 셸·네트워크가 격리(비활성)됩니다.',
      }
    : approvalMode === 'ask_for_approval' && !ceoFullDelegation
      ? {
          badge: '읽기 전용 MCP',
          tone: 'bg-[var(--secondary)]/55 text-[var(--muted-foreground)]',
          detail: '승인 요청 모드입니다. 읽기 전용 및 READ-핀 MCP 도구만 허용됩니다.',
        }
      : ceoFullDelegation || approvalMode === 'full_access'
        ? {
            badge: '운영 MCP · 전체 위임',
            tone: 'bg-[var(--warning-soft)]/60 text-[var(--foreground)]',
            detail: 'Worker/Helper에 도메인 쓰기 MCP · 셸 · 네트워크 권한이 부여됩니다. CEO·리뷰어·검증자는 읽기 전용 MCP만 사용합니다.',
          }
        : {
            badge: '운영 MCP 활성',
            tone: 'bg-[var(--link-soft)]/65 text-[var(--foreground)]',
            detail: 'Worker/Helper에 도메인 쓰기 MCP와 셸 권한이 부여됩니다. 직접 소스 수정은 Forge 후보 패치로 격리됩니다.',
          };

  return (
    <div
      data-testid="org-collab-mcp-capability-banner"
      className={`rounded-2xl px-3.5 py-2.5 flex flex-wrap items-center gap-2 text-[11px] leading-relaxed ${modeInfo.tone}`}
    >
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--background)]/85 font-semibold text-[var(--foreground)] shrink-0">
        <ShieldIcon className="w-3 h-3" />
        <span>{modeInfo.badge}</span>
      </span>
      <span>{modeInfo.detail}</span>
    </div>
  );
}

function CollabLaunchFormBody({
  ledger,
  profiles,
  candidateClient,
  workspaceId,
  approvalMode,
  externalBusy,
  externalError,
  onSubmit,
  onClose,
}: {
  readonly ledger: NativeOrganizationLedger;
  readonly profiles: readonly AgentProfileView[];
  readonly candidateClient?: OrganizationCollabCandidateIntentClient | undefined;
  readonly workspaceId?: string | null | undefined;
  readonly approvalMode?: ComposerApprovalMode | undefined;
  readonly externalBusy: boolean;
  readonly externalError: string | null;
  readonly onSubmit: (request: OrganizationMultiTeamLaunchRequest) => Promise<void> | void;
  readonly onClose: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const activeTeams = useMemo(() => ledger.teams.filter((e) => !isRetiredTeam(e)), [ledger.teams]);
  const launchableCount = useMemo(
    () => activeTeams.filter((entry) => entry.members.length > 0).length,
    [activeTeams],
  );
  const [selectionMode, setSelectionMode] = useState<OrganizationCollabSelectionMode>('CEO_AUTONOMOUS');
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(() => defaultSelectedTeamIds(activeTeams));
  const [ceoFullDelegation, setCeoFullDelegation] = useState(false);
  const [candidateIntents, setCandidateIntents] = useState<readonly OrganizationCollabCandidateIntent[]>([]);
  const [title, setTitle] = useState('');
  const [prompt, setPrompt] = useState('');
  const [touchedPrompt, setTouchedPrompt] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const busy = externalBusy || submitting;
  const trimmedPrompt = prompt.trim();
  const hasTeams = selectionMode === 'CEO_AUTONOMOUS' ? launchableCount >= 1 : selectedIds.size >= 1;
  const selectedTeamIds =
    selectionMode === 'CEO_AUTONOMOUS'
      ? []
      : activeTeams.filter((entry) => selectedIds.has(entry.team.teamId)).map((entry) => entry.team.teamId);
  const candidateTeamConflict = candidateIntents.some(
    (candidate) => !selectedTeamIds.includes(candidate.teamId),
  );
  const candidateDelegationConflict = candidateIntents.length > 0 && ceoFullDelegation;
  const canSubmit =
    !busy &&
    hasTeams &&
    trimmedPrompt.length > 0 &&
    !candidateTeamConflict &&
    !candidateDelegationConflict;
  const errorText = externalError ?? localError;

  const toggleTeam = (teamId: string): void => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(teamId)) next.delete(teamId);
      else next.add(teamId);
      return next;
    });
  };

  const handleSubmit = async (event: SubmitEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    setTouchedPrompt(true);
    if (!canSubmit) return;
    setSubmitting(true);
    setLocalError(null);
    try {
      await onSubmit({
        organizationId: ledger.organization.organizationId,
        teamIds: selectedTeamIds,
        selectionMode,
        ceoFullDelegation,
        title: deriveCollabTitle(title, trimmedPrompt),
        prompt: trimmedPrompt,
        ...(candidateIntents.length > 0 ? { candidateIntents } : {}),
      });
    } catch (failure: unknown) {
      setLocalError(describeOrganizationError(t, failure));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form data-testid="org-collab-launch-form" onSubmit={(event) => void handleSubmit(event)} className="space-y-4">
      <div className="space-y-1.5">
        <label htmlFor="org-collab-task-prompt" className={TW_FIELD_LABEL}>{t('organization.collab.taskPromptLabel')}</label>
        <textarea
          id="org-collab-task-prompt"
          data-testid="org-collab-prompt-input"
          autoFocus
          rows={4}
          value={prompt}
          disabled={busy}
          onBlur={() => setTouchedPrompt(true)}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder={t('organization.collab.taskPromptPlaceholder')}
          className={`${TW_INPUT} resize-y`}
        />
        {touchedPrompt && trimmedPrompt.length === 0 ? (
          <p className="text-[11px] text-[var(--error)]">{t('organization.collab.launchPromptRequired')}</p>
        ) : null}
      </div>

      <div className="space-y-1.5">
        <label htmlFor="org-collab-task-title" className={TW_FIELD_LABEL}>{t('organization.collab.taskTitleLabel')}</label>
        <input
          id="org-collab-task-title"
          data-testid="org-collab-title-input"
          type="text"
          value={title}
          disabled={busy}
          onChange={(e) => setTitle(e.target.value)}
          placeholder={t('organization.collab.taskTitlePlaceholder')}
          className={TW_INPUT}
        />
      </div>

      <TeamSelectionSection
        selectionMode={selectionMode}
        activeTeams={activeTeams}
        activeTeamsWithMembersCount={launchableCount}
        profiles={profiles}
        selectedIds={selectedIds}
        busy={busy}
        onChangeMode={setSelectionMode}
        onToggleTeam={toggleTeam}
      />

      {candidateClient !== undefined && workspaceId !== null && workspaceId !== undefined ? (
        <OrganizationCollabCandidateIntentBuilder
          client={candidateClient}
          workspaceId={workspaceId}
          ledger={ledger}
          profiles={profiles}
          selectionMode={selectionMode}
          selectedTeamIds={selectedTeamIds}
          candidateIntents={candidateIntents}
          busy={busy}
          onAdd={(candidate) => setCandidateIntents((items) => [...items, candidate])}
          onRemove={(teamId) =>
            setCandidateIntents((items) => items.filter((candidate) => candidate.teamId !== teamId))
          }
        />
      ) : null}

      {candidateTeamConflict ? (
        <p role="alert" className="text-xs text-[var(--warning)]">
          {t('organization.collab.candidateSelectedTeamChanged')}
        </p>
      ) : null}
      {candidateDelegationConflict ? (
        <p role="alert" className="text-xs text-[var(--warning)]">
          {t('organization.collab.candidateDisableFullDelegation')}
        </p>
      ) : null}

      <CeoDelegationSwitchCard
        enabled={ceoFullDelegation}
        busy={busy}
        onToggle={() => setCeoFullDelegation((prev) => !prev)}
      />

      <McpCapabilityModeBanner
        hasCandidates={candidateIntents.length > 0}
        approvalMode={approvalMode}
        ceoFullDelegation={ceoFullDelegation}
      />

      {errorText !== null ? (
        <div role="alert" className="flex items-start gap-2 px-3.5 py-2.5 rounded-xl bg-[var(--error-soft)] text-xs text-[var(--error)]">
          <AlertIcon className="w-3.5 h-3.5 shrink-0 mt-0.5" />
          <span>{errorText}</span>
        </div>
      ) : null}

      <div className="flex items-center justify-end gap-2 pt-1">
        <button type="button" disabled={busy} onClick={onClose} className={TW_BTN_CANCEL_PILL}>
          <span>{t('common.cancel')}</span>
        </button>
        <button type="submit" data-testid="org-collab-launch-submit" disabled={!canSubmit} className={TW_BTN_PRIMARY}>
          <GitBranchIcon className="w-3.5 h-3.5" />
          <span>{t('organization.collab.launchSubmit')}</span>
        </button>
      </div>
    </form>
  );
}

/** Goal-first modal dialog for launching a 2-tier organization collaboration session. */
export function OrganizationCollabLaunchModal({
  open = true,
  ledger,
  profiles,
  candidateClient,
  workspaceId,
  approvalMode,
  busy = false,
  error = null,
  onSubmit,
  onClose,
}: OrganizationCollabLaunchModalProps): ReactElement | null {
  const { t } = useTranslation();

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, busy, onClose]);

  if (!open) return null;

  return (
    <div className={TW_MODAL_BACKDROP}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t('organization.collab.launchModalTitle')}
        className="w-full max-w-xl max-h-[85vh] overflow-y-auto codex-scroll rounded-3xl border border-[var(--border)] bg-[var(--card)] p-6 space-y-4 text-left"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <h3 className="text-sm font-semibold text-[var(--foreground)]">{t('organization.collab.launchModalTitle')}</h3>
            <p className="text-xs text-[var(--muted-foreground)] leading-relaxed">{t('organization.collab.launchModalSubtitle')}</p>
          </div>
          <button
            type="button"
            disabled={busy}
            aria-label={t('organization.teamBuilder.close')}
            onClick={onClose}
            className="p-1 rounded-full hover:bg-[var(--secondary)] text-[var(--muted-foreground)] cursor-pointer shrink-0"
          >
            <CloseIcon className="w-4 h-4" />
          </button>
        </div>
        <CollabLaunchFormBody
          ledger={ledger}
          profiles={profiles}
          candidateClient={candidateClient}
          workspaceId={workspaceId}
          approvalMode={approvalMode}
          externalBusy={busy}
          externalError={error}
          onSubmit={onSubmit}
          onClose={onClose}
        />
      </div>
    </div>
  );
}
