import { useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { NativeOrganizationLedger, NativeOrganizationTeam } from '../../api/nativeOrganizationTypes';
import { buildPresetDraftFromOrganizationTeam } from '../../api/teamPresetClient';
import type {
  ApplyTeamPresetResponse,
  TeamPresetItem,
  UpsertTeamPresetRequest,
} from '../../api/teamPresetTypes';
import { TW_BTN_PRIMARY, TW_BTN_SECONDARY, TW_CARD, TW_FOCUS_RING } from '../../styles/twTokens';
import {
  EditPencilIcon,
  FolderClosedIcon,
  OrganizationHierarchyIcon,
  PackageBoxIcon,
  PlusIcon,
  TrashIcon,
} from '../icons/MonolineIcons';
import type { AgentProfileView, WorkspaceSkillView } from '../types/uiModels';
import { EngineGlyph } from './organization/OrganizationModelPill';
import { isRetiredTeam } from './organizationLedgerUi';
import { TeamPresetModal } from './TeamPresetModal';

export interface TeamPresetsViewBindings {
  readonly presets: readonly TeamPresetItem[];
  readonly activeLedger?: NativeOrganizationLedger | null | undefined;
  readonly onUpsertPreset: (request: UpsertTeamPresetRequest) => Promise<void>;
  readonly onDeletePreset: (presetId: string) => Promise<void>;
  readonly onApplyPreset?: ((presetId: string) => Promise<ApplyTeamPresetResponse>) | undefined;
}

function PresetCard({
  preset,
  deployDisabledReason,
  deploying,
  onDeploy,
  onEdit,
  onDelete,
}: {
  readonly preset: TeamPresetItem;
  readonly deployDisabledReason: string | null;
  readonly deploying: boolean;
  readonly onDeploy?: (() => void) | undefined;
  readonly onEdit: () => void;
  readonly onDelete: () => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <article
      data-testid={`team-preset-card-${preset.presetId}`}
      className={`${TW_CARD} p-4 flex flex-col justify-between gap-3`}
    >
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0 space-y-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <FolderClosedIcon className="w-4 h-4 shrink-0 text-[var(--link)]" />
              <h4 className="text-sm font-semibold text-[var(--foreground)] truncate">
                {preset.displayName}
              </h4>
              <span className="rounded-full bg-[var(--secondary)] px-2 py-0.5 font-mono text-[11px] text-[var(--muted-foreground)] tabular-nums">
                {t('admin.teamPresets.seatCount', { count: preset.members.length })}
              </span>
            </div>
            <p className="font-mono text-[11px] text-[var(--muted-foreground)]">{preset.presetId}</p>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {onDeploy !== undefined ? (
              <button
                type="button"
                data-testid={`team-preset-deploy-${preset.presetId}`}
                disabled={deploying || deployDisabledReason !== null}
                title={deployDisabledReason ?? undefined}
                onClick={onDeploy}
                className={`${TW_BTN_PRIMARY} text-xs py-1.5 px-2.5`}
              >
                <OrganizationHierarchyIcon className="w-3.5 h-3.5" />
                <span>{t(deploying ? 'admin.teamPresets.deploying' : 'admin.teamPresets.deploy')}</span>
              </button>
            ) : null}
            <button
              type="button"
              aria-label={t('admin.teamPresets.editAria', { name: preset.displayName })}
              onClick={onEdit}
              className={`${TW_BTN_SECONDARY} text-xs py-1.5 px-2`}
            >
              <EditPencilIcon className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              aria-label={t('admin.teamPresets.deleteAria', { name: preset.displayName })}
              onClick={onDelete}
              className={`${TW_BTN_SECONDARY} text-xs py-1.5 px-2`}
            >
              <TrashIcon className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {preset.description.length > 0 ? (
          <p className="text-xs text-[var(--muted-foreground)] leading-relaxed">{preset.description}</p>
        ) : null}

        <ul className="divide-y divide-[var(--card-border)]/70 rounded-xl bg-[var(--secondary)]/40 px-3 py-1">
          {preset.members.map((member, idx) => (
            <li
              key={`${preset.presetId}-${String(idx)}-${member.displayName}`}
              className="flex flex-wrap items-center justify-between gap-2 py-1.5 text-xs"
            >
              <div className="flex min-w-0 items-center gap-2">
                <EngineGlyph engine={member.cliEngine} className="w-3.5 h-3.5 shrink-0" />
                <span className="font-medium text-[var(--foreground)] truncate">{member.displayName}</span>
                <span className="rounded-lg bg-[var(--background)] px-1.5 py-0.5 text-[11px] text-[var(--muted-foreground)]">
                  {member.roleLabel}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px] text-[var(--muted-foreground)]">
                <span>
                  {member.modelId} · {member.reasoningEffort}
                </span>
                {member.personaSkillId !== null ? (
                  <span className="rounded-full bg-[var(--link-soft)] px-2 py-0.5 text-[var(--link)]">
                    {member.personaSkillId}
                  </span>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      </div>
    </article>
  );
}

export function TeamPresetsSection({
  bindings,
  profiles,
  availableSkills = [],
}: {
  readonly bindings: TeamPresetsViewBindings;
  readonly profiles: readonly AgentProfileView[];
  readonly availableSkills?: readonly WorkspaceSkillView[] | undefined;
}): ReactElement {
  const { t } = useTranslation();
  const [modalState, setModalState] = useState<
    | { readonly mode: 'create'; readonly draft?: UpsertTeamPresetRequest | undefined }
    | { readonly mode: 'edit'; readonly draft: UpsertTeamPresetRequest }
    | null
  >(null);
  const [deployingId, setDeployingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const ledger = bindings.activeLedger ?? null;
  const activeOrgTeams =
    ledger !== null && ledger.organization.state === 'ACTIVE'
      ? ledger.teams.filter((entry) => !isRetiredTeam(entry) && entry.members.length >= 2)
      : [];

  const deployDisabledReason =
    ledger === null || ledger.organization.state !== 'ACTIVE'
      ? t('admin.teamPresets.deployNeedsOrg')
      : ledger.teams.length >= ledger.capacity.teamsLimit
        ? t('admin.teamPresets.deployCapReached', { limit: ledger.capacity.teamsLimit })
        : null;

  const handleDeploy = async (preset: TeamPresetItem): Promise<void> => {
    if (bindings.onApplyPreset === undefined || deployingId !== null) return;
    setDeployingId(preset.presetId);
    setActionError(null);
    setNotice(null);
    try {
      const receipt = await bindings.onApplyPreset(preset.presetId);
      setNotice(
        t('admin.teamPresets.deployedNotice', {
          team: receipt.teamMutation.team.team.name,
          created: receipt.createdProfileIds.length,
          reused: receipt.reusedProfileIds.length,
        }),
      );
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : String(err));
    } finally {
      setDeployingId(null);
    }
  };

  const handleSaveOrgTeam = (entry: NativeOrganizationTeam): void => {
    setModalState({
      mode: 'create',
      draft: buildPresetDraftFromOrganizationTeam(entry, profiles),
    });
  };

  return (
    <section
      data-testid="team-presets-section"
      aria-label={t('admin.teamPresets.heading')}
      className="space-y-3 pb-2 border-b border-[var(--card-border)]"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <PackageBoxIcon className="w-4 h-4 text-[var(--foreground)]" />
            <h3 className="text-sm font-semibold text-[var(--foreground)]">
              {t('admin.teamPresets.heading')}
            </h3>
            <span className="rounded-full bg-[var(--secondary)] px-2 py-0.5 font-mono text-[11px] text-[var(--muted-foreground)] tabular-nums">
              {bindings.presets.length}
            </span>
          </div>
          <p className="text-xs text-[var(--muted-foreground)]">{t('admin.teamPresets.subtitle')}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {activeOrgTeams.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs text-[var(--muted-foreground)]">
                {t('admin.teamPresets.saveFromOrgLabel')}
              </span>
              {activeOrgTeams.map((entry) => (
                <button
                  key={entry.team.teamId}
                  type="button"
                  onClick={() => { handleSaveOrgTeam(entry); }}
                  className={`${TW_BTN_SECONDARY} text-xs py-1 px-2.5`}
                >
                  <PlusIcon className="w-3 h-3" />
                  <span>{entry.team.name}</span>
                </button>
              ))}
            </div>
          ) : null}

          <button
            type="button"
            data-testid="team-preset-create-btn"
            onClick={() => { setModalState({ mode: 'create' }); }}
            className={`${TW_BTN_SECONDARY} text-xs`}
          >
            {t('admin.teamPresets.create')}
          </button>
        </div>
      </div>

      {notice !== null ? (
        <p role="status" className="text-xs text-[var(--success)]">
          {notice}
        </p>
      ) : null}
      {actionError !== null ? (
        <p role="alert" className="text-xs text-[var(--error)]">
          {actionError}
        </p>
      ) : null}

      {bindings.presets.length === 0 ? (
        <p className="text-xs text-[var(--muted-foreground)] py-1">{t('admin.teamPresets.emptyHint')}</p>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          {bindings.presets.map((preset) => (
            <PresetCard
              key={preset.presetId}
              preset={preset}
              deployDisabledReason={deployDisabledReason}
              deploying={deployingId === preset.presetId}
              onDeploy={
                bindings.onApplyPreset !== undefined
                  ? () => { void handleDeploy(preset); }
                  : undefined
              }
              onEdit={() => {
                setModalState({
                  mode: 'edit',
                  draft: {
                    presetId: preset.presetId,
                    displayName: preset.displayName,
                    description: preset.description,
                    members: preset.members,
                  },
                });
              }}
              onDelete={() => {
                setActionError(null);
                void bindings.onDeletePreset(preset.presetId).catch((err: unknown) => {
                  setActionError(err instanceof Error ? err.message : String(err));
                });
              }}
            />
          ))}
        </div>
      )}

      {modalState !== null ? (
        <TeamPresetModal
          mode={modalState.mode}
          initialPreset={modalState.draft}
          availableSkills={availableSkills}
          onSubmit={bindings.onUpsertPreset}
          onClose={() => { setModalState(null); }}
        />
      ) : null}
    </section>
  );
}

export function OrganizationTeamPresetShelf({
  presets,
  disabled,
  onDeployPreset,
}: {
  readonly presets: readonly TeamPresetItem[];
  readonly disabled?: boolean | undefined;
  readonly onDeployPreset: (presetId: string) => Promise<void>;
}): ReactElement | null {
  const { t } = useTranslation();
  const [deployingId, setDeployingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (presets.length === 0) return null;

  const handleClick = async (presetId: string): Promise<void> => {
    if (deployingId !== null || disabled === true) return;
    setDeployingId(presetId);
    setError(null);
    try {
      await onDeployPreset(presetId);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setDeployingId(null);
    }
  };

  return (
    <div
      data-testid="org-team-preset-shelf"
      className="rounded-2xl border border-[var(--card-border)] bg-[var(--card)] px-4 py-3 space-y-2"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="space-y-0.5">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--foreground)]">
            <PackageBoxIcon className="w-3.5 h-3.5 text-[var(--link)]" />
            <span>{t('organization.teams.presetsShelfTitle')}</span>
          </div>
          <p className="text-xs text-[var(--muted-foreground)]">
            {t('organization.teams.presetsShelfHint')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {presets.map((preset) => {
            const busy = deployingId === preset.presetId;
            return (
              <button
                key={preset.presetId}
                type="button"
                data-testid={`org-deploy-preset-${preset.presetId}`}
                disabled={disabled === true || deployingId !== null}
                onClick={() => { void handleClick(preset.presetId); }}
                className={`inline-flex items-center gap-1.5 rounded-xl bg-[var(--secondary)] hover:bg-[var(--secondary)]/80 px-3 py-1.5 text-xs font-medium text-[var(--foreground)] transition-colors cursor-pointer disabled:opacity-50 ${TW_FOCUS_RING}`}
              >
                <FolderClosedIcon className="w-3.5 h-3.5 text-[var(--link)]" />
                <span className="tabular-nums">
                  {busy
                    ? t('organization.teams.deployingPreset', { name: preset.displayName })
                    : t('organization.teams.deployPreset', {
                        name: preset.displayName,
                        count: preset.members.length,
                      })}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {error !== null ? (
        <p role="alert" className="text-xs text-[var(--error)]">
          {error}
        </p>
      ) : null}
    </div>
  );
}
