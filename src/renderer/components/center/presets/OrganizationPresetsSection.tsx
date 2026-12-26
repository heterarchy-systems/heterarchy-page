import { useEffect, useState, type KeyboardEvent, type ReactElement } from 'react';
import { buildOrganizationPresetDraftFromLedger } from '../../../api/organizationPresetClient';
import type {
  ApplyOrganizationPresetInput,
  ApplyOrganizationPresetResponse,
  OrganizationPresetItem,
  UpsertOrganizationPresetInput,
} from '../../../api/organizationPresetTypes';
import type { NativeOrganizationLedger } from '../../../api/nativeOrganizationTypes';
import type { TeamPresetItem } from '../../../api/teamPresetTypes';
import type { ConsoleProjectItem } from '../../../api/types';
import {
  TW_BTN_CANCEL_PILL,
  TW_BTN_PRIMARY,
  TW_BTN_SECONDARY,
  TW_CARD,
  TW_FOCUS_RING,
  TW_INPUT,
  TW_MODAL_BACKDROP,
  TW_MODAL_SURFACE,
  TW_SUB_CARD,
} from '../../../styles/twTokens';
import {
  ChevronDownIcon,
  ChevronRightIcon,
  CloseIcon,
  EditPencilIcon,
  FolderClosedIcon,
  OrganizationHierarchyIcon,
  PlusIcon,
  ShieldIcon,
  TrashIcon,
} from '../../icons/MonolineIcons';
import type { AgentProfileView, WorkspaceSkillView } from '../../types/uiModels';
import { EngineGlyph } from '../organization/OrganizationModelPill';
import { OrganizationPresetModal } from './OrganizationPresetModal';
import type { OrganizationPresetsViewBindings } from './useOrganizationPresetsController';
import { describeError } from '../../../api/gatewayErrors';

function OrganizationPresetCard({
  preset,
  gatewayOnline,
  onApplyClick,
  onEditClick,
  onDeleteClick,
}: {
  readonly preset: OrganizationPresetItem;
  readonly gatewayOnline: boolean;
  readonly onApplyClick: () => void;
  readonly onEditClick: () => void;
  readonly onDeleteClick: () => void;
}): ReactElement {
  const [expanded, setExpanded] = useState(false);
  const totalTeamMembers = preset.teams.reduce((sum, team) => sum + team.members.length, 0);
  const totalAgents = 1 + totalTeamMembers;
  const summaryText = preset.organization_purpose || preset.description;

  return (
    <article
      data-testid={`org-preset-card-${preset.preset_id}`}
      className={`${TW_CARD} p-4 flex flex-col justify-between gap-3.5`}
    >
      <div className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0 space-y-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <OrganizationHierarchyIcon className="w-4 h-4 shrink-0 text-[var(--link)]" />
              <h4 className="text-sm font-semibold text-[var(--foreground)] truncate">
                {preset.display_name}
              </h4>
              <span className="rounded-full bg-[var(--secondary)] px-2 py-0.5 font-mono text-[11px] text-[var(--muted-foreground)] tabular-nums">
                {preset.teams.length}개 팀 · 총 {totalAgents}명
              </span>
            </div>
            <p className="font-mono text-[11px] text-[var(--muted-foreground)]">{preset.preset_id}</p>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              aria-label={`${preset.display_name} 조직 프리셋 편집`}
              onClick={onEditClick}
              className={`${TW_BTN_SECONDARY} text-xs py-1.5 px-2 cursor-pointer ${TW_FOCUS_RING}`}
            >
              <EditPencilIcon className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              aria-label={`${preset.display_name} 조직 프리셋 삭제`}
              onClick={onDeleteClick}
              className={`${TW_BTN_SECONDARY} text-xs py-1.5 px-2 cursor-pointer ${TW_FOCUS_RING}`}
            >
              <TrashIcon className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {summaryText.length > 0 ? (
          <p className="text-xs text-[var(--muted-foreground)] leading-relaxed">{summaryText}</p>
        ) : null}

        <div className={`${TW_SUB_CARD} p-3 space-y-1.5`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--link)]">
              <ShieldIcon className="w-3.5 h-3.5" />
              <span>CEO 오케스트레이터</span>
            </span>
            {preset.orchestrator.personaSkillId !== null ? (
              <span className="rounded-full bg-[var(--link-soft)] px-2 py-0.5 font-mono text-[11px] text-[var(--link)]">
                {preset.orchestrator.personaSkillId}
              </span>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex min-w-0 items-center gap-2">
              <EngineGlyph engine={preset.orchestrator.cliEngine} className="w-3.5 h-3.5 shrink-0" />
              <span className="font-semibold text-[var(--foreground)] truncate">
                {preset.orchestrator.displayName}
              </span>
              <span className="rounded-lg bg-[var(--background)] px-1.5 py-0.5 text-[11px] text-[var(--muted-foreground)]">
                {preset.orchestrator.roleLabel}
              </span>
            </div>
            <span className="font-mono text-[11px] text-[var(--muted-foreground)]">
              {preset.orchestrator.modelId} · {preset.orchestrator.reasoningEffort}
            </span>
          </div>
        </div>

        <div className="space-y-1.5">
          <button
            type="button"
            aria-expanded={expanded}
            onClick={() => { setExpanded((prev) => !prev); }}
            className={`inline-flex items-center gap-1.5 text-xs font-medium text-[var(--foreground)] hover:text-[var(--link)] cursor-pointer rounded-lg ${TW_FOCUS_RING}`}
          >
            {expanded ? (
              <ChevronDownIcon className="w-3.5 h-3.5" />
            ) : (
              <ChevronRightIcon className="w-3.5 h-3.5" />
            )}
            <span className="tabular-nums">포함 부서/팀 ({preset.teams.length}개)</span>
          </button>

          <ul className="divide-y divide-[var(--card-border)]/70 rounded-xl bg-[var(--secondary)]/40 px-3 py-1">
            {preset.teams.map((team, tIdx) => (
              <li key={`${preset.preset_id}-t-${String(tIdx)}`} className="py-2 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <FolderClosedIcon className="w-3.5 h-3.5 shrink-0 text-[var(--link)]" />
                    <span className="font-medium text-[var(--foreground)] truncate">{team.team_name}</span>
                  </div>
                  <span className="rounded-full bg-[var(--background)] px-2 py-0.5 font-mono text-[11px] text-[var(--muted-foreground)] tabular-nums">
                    {team.members.length}명
                  </span>
                </div>
                {expanded ? (
                  <ul className="space-y-1 pl-5">
                    {team.members.map((member, mIdx) => (
                      <li
                        key={`${preset.preset_id}-t-${String(tIdx)}-m-${String(mIdx)}`}
                        className="flex flex-wrap items-center justify-between gap-1.5 text-[11px]"
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          <EngineGlyph engine={member.cliEngine} className="w-3 h-3 shrink-0" />
                          <span className="text-[var(--foreground)] truncate">{member.displayName}</span>
                          <span className="text-[var(--muted-foreground)]">({member.roleLabel})</span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1 font-mono text-[var(--muted-foreground)]">
                          <span>{member.modelId} · {member.reasoningEffort}</span>
                          {member.personaSkillId !== null ? (
                            <span className="rounded-full bg-[var(--link-soft)] px-1.5 py-0.5 text-[var(--link)]">
                              {member.personaSkillId}
                            </span>
                          ) : null}
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className="flex items-center justify-end pt-1">
        <button
          type="button"
          data-testid={`org-preset-apply-${preset.preset_id}`}
          disabled={!gatewayOnline}
          onClick={onApplyClick}
          className={`${TW_BTN_PRIMARY} w-full justify-center py-2 text-xs cursor-pointer ${TW_FOCUS_RING}`}
        >
          <OrganizationHierarchyIcon className="w-3.5 h-3.5" />
          <span>CEO 포함 조직 일괄 세팅</span>
        </button>
      </div>
    </article>
  );
}

function ApplyOrganizationPresetDialog({
  preset,
  initialWorkspaceId,
  initialOrganizationId,
  initialOrgName,
  initialProjects,
  onLoadProjects,
  onConfirm,
  onClose,
}: {
  readonly preset: OrganizationPresetItem;
  readonly initialWorkspaceId: string | null;
  readonly initialOrganizationId: string | null;
  readonly initialOrgName: string | null;
  readonly initialProjects: readonly ConsoleProjectItem[];
  readonly onLoadProjects?: (() => Promise<readonly ConsoleProjectItem[]>) | undefined;
  readonly onConfirm: (input: ApplyOrganizationPresetInput) => Promise<void>;
  readonly onClose: () => void;
}): ReactElement {
  const [projects, setProjects] = useState<readonly ConsoleProjectItem[]>(initialProjects);
  const [workspaceId, setWorkspaceId] = useState(
    initialWorkspaceId ?? initialProjects[0]?.workspaceId ?? '',
  );
  const [organizationName, setOrganizationName] = useState(
    initialOrgName?.trim() || preset.display_name,
  );
  const [createNewOrg, setCreateNewOrg] = useState(initialOrganizationId === null);
  const [replaceExistingTeams, setReplaceExistingTeams] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (onLoadProjects === undefined) return;
    let cancelled = false;
    void onLoadProjects()
      .then((list) => {
        if (cancelled) return;
        setProjects(list);
        setWorkspaceId((prev) => (prev.length > 0 ? prev : (list[0]?.workspaceId ?? '')));
      })
      .catch(() => {
        // Keep initial workspace fallback if project list fails
      });
    return () => {
      cancelled = true;
    };
  }, [onLoadProjects]);

  const showFallbackWorkspace =
    initialWorkspaceId !== null &&
    initialWorkspaceId.length > 0 &&
    !projects.some((p) => p.workspaceId === initialWorkspaceId);

  const handleConfirm = async (): Promise<void> => {
    if (submitting || workspaceId.trim().length === 0) return;
    setSubmitting(true);
    setError(null);
    try {
      const targetingExisting =
        !createNewOrg &&
        initialOrganizationId !== null &&
        workspaceId.trim() === (initialWorkspaceId ?? '');
      await onConfirm({
        workspace_id: workspaceId.trim(),
        ...(createNewOrg
          ? { create_new: true }
          : targetingExisting
            ? { organization_id: initialOrganizationId, create_new: false }
            : {}),
        organization_name: organizationName.trim() || preset.display_name,
        replace_existing_teams: replaceExistingTeams,
        reuse_idle_profiles: true,
      });
      onClose();
    } catch (err: unknown) {
      setError(describeError(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className={TW_MODAL_BACKDROP}
      onKeyDown={(e: KeyboardEvent<HTMLDivElement>) => {
        if (e.key === 'Escape' && !submitting) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="CEO 포함 조직 일괄 세팅"
        className={TW_MODAL_SURFACE}
      >
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-base font-semibold text-[var(--foreground)]">
            CEO 포함 조직 일괄 세팅
          </h3>
          <button
            type="button"
            aria-label="일괄 세팅 창 닫기"
            onClick={onClose}
            className={`rounded-lg p-1.5 text-[var(--muted-foreground)] hover:bg-[var(--secondary)] cursor-pointer ${TW_FOCUS_RING}`}
          >
            <CloseIcon className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs text-[var(--muted-foreground)] leading-relaxed">
          <strong className="text-[var(--foreground)]">{preset.display_name}</strong> 블루프린트로
          CEO 오케스트레이터(<span className="font-mono">{preset.orchestrator.modelId}</span>)와{' '}
          {preset.teams.length}개 팀을 대상 프로젝트에 한 번에 생성·배치합니다.
        </p>

        <div className="space-y-3">
          <div className="space-y-1">
            <label htmlFor="apply-org-workspace" className="text-xs font-medium text-[var(--foreground)]">
              대상 프로젝트 (워크스페이스)
            </label>
            <select
              id="apply-org-workspace"
              data-testid="org-preset-apply-workspace-select"
              value={workspaceId}
              onChange={(e) => { setWorkspaceId(e.target.value); }}
              className={`${TW_INPUT} cursor-pointer focus:border-[var(--link)] ${TW_FOCUS_RING}`}
            >
              {workspaceId.length === 0 ? <option value="">프로젝트를 선택해 주세요</option> : null}
              {showFallbackWorkspace ? (
                <option value={initialWorkspaceId}>현재 활성 워크스페이스 ({initialWorkspaceId})</option>
              ) : null}
              {projects.map((proj) => (
                <option key={proj.workspaceId} value={proj.workspaceId}>
                  {proj.displayName} ({proj.hostPath})
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label htmlFor="apply-org-name" className="text-xs font-medium text-[var(--foreground)]">
              조직 표시 이름
            </label>
            <input
              id="apply-org-name"
              data-testid="org-preset-apply-name-input"
              type="text"
              value={organizationName}
              onChange={(e) => { setOrganizationName(e.target.value); }}
              className={`${TW_INPUT} focus:border-[var(--link)] ${TW_FOCUS_RING}`}
            />
          </div>

          <label className="flex items-center gap-2 text-xs text-[var(--foreground)] cursor-pointer">
            <input
              type="checkbox"
              data-testid="org-preset-create-new-checkbox"
              checked={createNewOrg}
              onChange={(e) => { setCreateNewOrg(e.target.checked); }}
              className="size-4 rounded accent-[var(--foreground)]"
            />
            <span>기존 조직을 유지하고 새 조직으로 추가 생성</span>
          </label>

          <label className="flex items-center gap-2 text-xs text-[var(--foreground)] cursor-pointer">
            <input
              type="checkbox"
              checked={replaceExistingTeams}
              onChange={(e) => { setReplaceExistingTeams(e.target.checked); }}
              className="size-4 rounded accent-[var(--foreground)]"
            />
            <span>기존 팀 구성을 대체하고 유휴 에이전트 프로필 재사용</span>
          </label>
        </div>

        {error !== null ? (
          <p role="alert" className="text-xs text-[var(--error)]">
            {error}
          </p>
        ) : null}

        <div className="flex items-center justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className={TW_BTN_CANCEL_PILL}>
            취소
          </button>
          <button
            type="button"
            data-testid="org-preset-confirm-apply-btn"
            disabled={submitting || workspaceId.trim().length === 0}
            onClick={() => { void handleConfirm(); }}
            className={`${TW_BTN_PRIMARY} px-5 py-2 cursor-pointer ${TW_FOCUS_RING}`}
          >
            {submitting ? '세팅 중…' : '일괄 세팅 실행'}
          </button>
        </div>
      </div>
    </div>
  );
}

function PresetsSectionHeader({
  presetCount,
  activeLedger,
  onSaveFromLedger,
  onCreateNew,
}: {
  readonly presetCount: number;
  readonly activeLedger: NativeOrganizationLedger | null;
  readonly onSaveFromLedger: (ledger: NativeOrganizationLedger) => void;
  readonly onCreateNew: () => void;
}): ReactElement {
  const activeOrg =
    activeLedger !== null && activeLedger.organization.state === 'ACTIVE' ? activeLedger : null;
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="space-y-0.5">
        <div className="flex items-center gap-2">
          <OrganizationHierarchyIcon className="w-4 h-4 text-[var(--foreground)]" />
          <h3 className="text-sm font-semibold text-[var(--foreground)]">조직 프리셋</h3>
          <span className="rounded-full bg-[var(--secondary)] px-2 py-0.5 font-mono text-[11px] text-[var(--muted-foreground)] tabular-nums">
            {presetCount}
          </span>
        </div>
        <p className="text-xs text-[var(--muted-foreground)]">
          CEO 오케스트레이터와 부서별 팀 구성을 함께 저장해 프로젝트에 클릭 한 번으로 일괄 세팅합니다.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {activeOrg !== null ? (
          <button
            type="button"
            data-testid="org-preset-save-from-ledger-btn"
            onClick={() => { onSaveFromLedger(activeOrg); }}
            className={`${TW_BTN_SECONDARY} text-xs cursor-pointer ${TW_FOCUS_RING}`}
          >
            <PlusIcon className="w-3.5 h-3.5" />
            <span>현재 조직 저장 ({activeOrg.organization.displayName})</span>
          </button>
        ) : null}
        <button
          type="button"
          data-testid="org-preset-create-btn"
          onClick={onCreateNew}
          className={`${TW_BTN_PRIMARY} text-xs cursor-pointer ${TW_FOCUS_RING}`}
        >
          <PlusIcon className="w-3.5 h-3.5" />
          <span>조직 프리셋 만들기</span>
        </button>
      </div>
    </div>
  );
}

function PresetsGridOrEmpty({
  presets,
  loading,
  gatewayOnline,
  onApply,
  onEdit,
  onDelete,
}: {
  readonly presets: readonly OrganizationPresetItem[];
  readonly loading: boolean;
  readonly gatewayOnline: boolean;
  readonly onApply: (preset: OrganizationPresetItem) => void;
  readonly onEdit: (preset: OrganizationPresetItem) => void;
  readonly onDelete: (presetId: string) => void;
}): ReactElement {
  if (presets.length === 0) {
    return (
      <div className={`${TW_CARD} p-6 text-center space-y-2`}>
        <div className="w-9 h-9 mx-auto rounded-xl bg-[var(--secondary)] flex items-center justify-center text-[var(--muted-foreground)]">
          <OrganizationHierarchyIcon className="w-4 h-4" />
        </div>
        <div className="text-sm font-medium text-[var(--foreground)]">
          {loading ? '조직 프리셋을 불러오는 중…' : '저장된 조직 프리셋이 없습니다'}
        </div>
        <p className="text-xs text-[var(--muted-foreground)]">
          CEO와 부서 팀 구성을 블루프린트로 저장해 두면 언제든 조직 전체를 일괄 세팅할 수 있습니다.
        </p>
      </div>
    );
  }
  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
      {presets.map((preset) => (
        <OrganizationPresetCard
          key={preset.preset_id}
          preset={preset}
          gatewayOnline={gatewayOnline}
          onApplyClick={() => { onApply(preset); }}
          onEditClick={() => { onEdit(preset); }}
          onDeleteClick={() => { onDelete(preset.preset_id); }}
        />
      ))}
    </div>
  );
}

function buildPresetEditDraft(preset: OrganizationPresetItem): UpsertOrganizationPresetInput {
  return {
    preset_id: preset.preset_id,
    display_name: preset.display_name,
    description: preset.description,
    organization_purpose: preset.organization_purpose,
    orchestrator: preset.orchestrator,
    teams: preset.teams,
  };
}

function formatApplyPresetNotice(
  presetDisplayName: string,
  receipt: ApplyOrganizationPresetResponse,
): string {
  return `조직 블루프린트 "${presetDisplayName}" 세팅 완료 — 팀 ${receipt.created_team_ids.length}개 · 신규 프로필 ${receipt.created_profile_ids.length}개 · 재사용 ${receipt.reused_profile_ids.length}개`;
}

function resolveOrganizationPresetsContext(props: OrganizationPresetsSectionProps): {
  readonly savedTeamPresets: readonly TeamPresetItem[];
  readonly activeLedger: NativeOrganizationLedger | null;
  readonly profiles: readonly AgentProfileView[];
  readonly availableSkills: readonly WorkspaceSkillView[];
  readonly initialWorkspaceId: string | null;
  readonly initialOrganizationId: string | null;
  readonly initialOrgName: string | null;
  readonly initialProjects: readonly ConsoleProjectItem[];
} {
  const activeLedger = props.activeLedger ?? null;
  return {
    savedTeamPresets: props.savedTeamPresets ?? [],
    activeLedger,
    profiles: props.profiles ?? [],
    availableSkills: props.availableSkills ?? [],
    initialWorkspaceId: props.activeWorkspaceId ?? activeLedger?.organization.workspaceId ?? null,
    initialOrganizationId: activeLedger?.organization.organizationId ?? null,
    initialOrgName: props.activeOrganizationName ?? activeLedger?.organization.displayName ?? null,
    initialProjects: props.bindings.projects ?? [],
  };
}

interface OrganizationPresetsSectionProps {
  readonly bindings: OrganizationPresetsViewBindings;
  readonly savedTeamPresets?: readonly TeamPresetItem[] | undefined;
  readonly activeLedger?: NativeOrganizationLedger | null | undefined;
  readonly profiles?: readonly AgentProfileView[] | undefined;
  readonly availableSkills?: readonly WorkspaceSkillView[] | undefined;
  readonly activeWorkspaceId?: string | null | undefined;
  readonly activeOrganizationName?: string | null | undefined;
  readonly gatewayOnline: boolean;
  readonly onAfterApply?: ((receipt: ApplyOrganizationPresetResponse) => void | Promise<void>) | undefined;
}

export function OrganizationPresetsSection(props: OrganizationPresetsSectionProps): ReactElement {
  const { bindings, gatewayOnline, onAfterApply } = props;
  const ctx = resolveOrganizationPresetsContext(props);
  const [modalState, setModalState] = useState<
    | { readonly mode: 'create'; readonly draft?: UpsertOrganizationPresetInput | undefined }
    | { readonly mode: 'edit'; readonly draft: UpsertOrganizationPresetInput }
    | null
  >(null);
  const [applyTarget, setApplyTarget] = useState<OrganizationPresetItem | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const visibleError = actionError ?? bindings.error ?? null;

  const handleApplyConfirm = async (
    preset: OrganizationPresetItem,
    input: ApplyOrganizationPresetInput,
  ): Promise<void> => {
    const receipt = await bindings.onApplyPreset(preset.preset_id, input);
    setNotice(formatApplyPresetNotice(preset.display_name, receipt));
    setActionError(null);
    await onAfterApply?.(receipt);
  };

  const handleDeletePreset = (presetId: string): void => {
    setActionError(null);
    void bindings.onDeletePreset(presetId).catch((err: unknown) => {
      setActionError(describeError(err));
    });
  };

  return (
    <section
      data-testid="organization-presets-section"
      aria-label="조직 프리셋"
      className="space-y-4"
    >
      <PresetsSectionHeader
        presetCount={bindings.presets.length}
        activeLedger={ctx.activeLedger}
        onSaveFromLedger={(ledger) => {
          setModalState({
            mode: 'create',
            draft: buildOrganizationPresetDraftFromLedger(ledger, ctx.profiles),
          });
        }}
        onCreateNew={() => { setModalState({ mode: 'create' }); }}
      />

      {notice !== null ? (
        <p role="status" className="text-xs text-[var(--success)]">
          {notice}
        </p>
      ) : null}
      {visibleError !== null ? (
        <p role="alert" className="text-xs text-[var(--error)]">
          {visibleError}
        </p>
      ) : null}

      <PresetsGridOrEmpty
        presets={bindings.presets}
        loading={bindings.loading === true}
        gatewayOnline={gatewayOnline}
        onApply={setApplyTarget}
        onEdit={(preset) => {
          setModalState({ mode: 'edit', draft: buildPresetEditDraft(preset) });
        }}
        onDelete={handleDeletePreset}
      />

      {modalState !== null ? (
        <OrganizationPresetModal
          mode={modalState.mode}
          initialPreset={modalState.draft}
          savedTeamPresets={ctx.savedTeamPresets}
          availableSkills={ctx.availableSkills}
          onSubmit={bindings.onUpsertPreset}
          onClose={() => { setModalState(null); }}
        />
      ) : null}

      {applyTarget !== null ? (
        <ApplyOrganizationPresetDialog
          preset={applyTarget}
          initialWorkspaceId={ctx.initialWorkspaceId}
          initialOrganizationId={ctx.initialOrganizationId}
          initialOrgName={ctx.initialOrgName}
          initialProjects={ctx.initialProjects}
          onLoadProjects={bindings.onLoadProjects}
          onConfirm={(input) => handleApplyConfirm(applyTarget, input)}
          onClose={() => { setApplyTarget(null); }}
        />
      ) : null}
    </section>
  );
}
