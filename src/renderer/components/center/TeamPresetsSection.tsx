import { useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { NativeOrganizationLedger, NativeOrganizationTeam } from '../../api/nativeOrganizationTypes';
import { buildPresetDraftFromOrganizationTeam, presetMemberSearchText } from '../../api/teamPresetClient';
import type {
  ApplyTeamPresetResponse,
  TeamPresetItem,
  TeamPresetMemberSpec,
  UpsertTeamPresetRequest,
} from '../../api/teamPresetTypes';
import { TW_BTN_PRIMARY, TW_BTN_SECONDARY, TW_CARD, TW_FOCUS_RING } from '../../styles/twTokens';
import {
  ChevronDownIcon,
  ChevronRightIcon,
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
import { describeError } from '../../api/gatewayErrors';

export interface TeamPresetsViewBindings {
  readonly presets: readonly TeamPresetItem[];
  readonly error?: string | null | undefined;
  readonly activeLedger?: NativeOrganizationLedger | null | undefined;
  readonly onUpsertPreset: (request: UpsertTeamPresetRequest) => Promise<void>;
  readonly onDeletePreset: (presetId: string) => Promise<void>;
  readonly onApplyPreset?: ((presetId: string) => Promise<ApplyTeamPresetResponse>) | undefined;
}

/** Title line of a foldable preset row; the whole line opens and closes the row. */
export function PresetFoldHeading({
  open,
  icon,
  title,
  meta,
  summary,
  onToggle,
}: {
  readonly open: boolean;
  readonly icon: ReactElement;
  readonly title: string;
  readonly meta: string;
  readonly summary: string;
  readonly onToggle: () => void;
}): ReactElement {
  const Chevron = open ? ChevronDownIcon : ChevronRightIcon;
  return (
    <h4 className="min-w-0 flex-1">
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        className={`flex w-full min-w-0 items-center gap-2 rounded-lg text-left cursor-pointer ${TW_FOCUS_RING}`}
      >
        <Chevron className="w-3.5 h-3.5 shrink-0 text-[var(--muted-foreground)]" />
        {icon}
        <span className="min-w-0 truncate text-sm font-semibold text-[var(--foreground)]">{title}</span>
        <span className="shrink-0 rounded-full bg-[var(--secondary)] px-2 py-0.5 text-[11px] font-normal text-[var(--muted-foreground)] tabular-nums">
          {meta}
        </span>
        {open ? null : (
          <span className="min-w-0 flex-1 truncate text-xs font-normal text-[var(--muted-foreground)]">
            {summary}
          </span>
        )}
      </button>
    </h4>
  );
}

/** One seat of a preset. Name, role, persona and model sit in fixed columns so rows line up. */
export function PresetMemberRow({ member }: { readonly member: TeamPresetMemberSpec }): ReactElement {
  return (
    <li className="grid grid-cols-2 items-center gap-x-4 gap-y-1 py-2 text-xs md:grid-cols-[minmax(0,1fr)_minmax(0,0.8fr)_minmax(0,1fr)_minmax(0,1.2fr)]">
      <div className="flex min-w-0 items-center gap-2">
        <EngineGlyph engine={member.cliEngine} className="w-3.5 h-3.5 shrink-0" />
        <span className="truncate font-medium text-[var(--foreground)]">{member.displayName}</span>
      </div>
      <span className="truncate text-[var(--muted-foreground)]">{member.roleLabel}</span>
      <span className="min-w-0">
        {member.personaSkillId !== null ? (
          <span
            title={member.personaSkillId}
            className="inline-block max-w-full truncate rounded-full bg-[var(--link-soft)] px-2 py-0.5 align-middle font-mono text-[11px] text-[var(--link)]"
          >
            {member.personaSkillId}
          </span>
        ) : null}
      </span>
      <span className="truncate text-right font-mono text-[11px] text-[var(--muted-foreground)]">
        {member.modelId} · {member.reasoningEffort}
      </span>
    </li>
  );
}

function PresetCard({
  preset,
  searching,
  deployDisabledReason,
  deploying,
  onDeploy,
  onEdit,
  onDelete,
}: {
  readonly preset: TeamPresetItem;
  readonly searching: boolean;
  readonly deployDisabledReason: string | null;
  readonly deploying: boolean;
  readonly onDeploy?: (() => void) | undefined;
  readonly onEdit: () => void;
  readonly onDelete: () => void;
}): ReactElement {
  const { t } = useTranslation();
  // Folded until opened; a search opens its matches so the matching seat is in view.
  const [toggled, setToggled] = useState<boolean | null>(null);
  const open = toggled ?? searching;
  return (
    <article data-testid={`team-preset-card-${preset.presetId}`} className={`${TW_CARD} px-4 py-3`}>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <PresetFoldHeading
          open={open}
          icon={<FolderClosedIcon className="w-4 h-4 shrink-0 text-[var(--link)]" />}
          title={preset.displayName}
          meta={t('admin.teamPresets.seatCount', { count: preset.members.length })}
          summary={preset.members.map((member) => member.displayName).join(', ')}
          onToggle={() => { setToggled(!open); }}
        />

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

      {open ? (
        <div className="mt-3 space-y-2.5">
          {preset.description.length > 0 ? (
            <p className="text-xs text-[var(--muted-foreground)] leading-relaxed">{preset.description}</p>
          ) : null}
          <ul className="divide-y divide-[var(--card-border)]/70 rounded-xl bg-[var(--secondary)]/40 px-3">
            {preset.members.map((member, idx) => (
              <PresetMemberRow key={`${String(idx)}-${member.displayName}`} member={member} />
            ))}
          </ul>
          <p className="font-mono text-[11px] text-[var(--muted-foreground)]">{preset.presetId}</p>
        </div>
      ) : null}
    </article>
  );
}

export function TeamPresetsSection({
  bindings,
  profiles,
  availableSkills = [],
  searchText = '',
}: {
  readonly bindings: TeamPresetsViewBindings;
  readonly profiles: readonly AgentProfileView[];
  readonly availableSkills?: readonly WorkspaceSkillView[] | undefined;
  /** Lower-cased search text; empty shows every preset. */
  readonly searchText?: string | undefined;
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
  const visibleError = actionError ?? bindings.error ?? null;
  const shownPresets = bindings.presets.filter((preset) =>
    `${preset.displayName} ${preset.presetId} ${preset.description} ${preset.members.map(presetMemberSearchText).join(' ')}`
      .toLowerCase()
      .includes(searchText),
  );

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
      setActionError(describeError(err));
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
      className="space-y-3"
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
      {visibleError !== null ? (
        <p role="alert" className="text-xs text-[var(--error)]">
          {visibleError}
        </p>
      ) : null}

      {shownPresets.length === 0 ? (
        <p className="text-xs text-[var(--muted-foreground)] py-1">
          {t(bindings.presets.length === 0 ? 'admin.teamPresets.emptyHint' : 'admin.profiles.searchNoMatch')}
        </p>
      ) : (
        <div className="space-y-2">
          {shownPresets.map((preset) => (
            <PresetCard
              key={preset.presetId}
              preset={preset}
              searching={searchText !== ''}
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
                  setActionError(describeError(err));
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
  onDeployPreset,
}: {
  readonly presets: readonly TeamPresetItem[];
  readonly onDeployPreset: (presetId: string) => Promise<void>;
}): ReactElement | null {
  const { t } = useTranslation();
  const [deployingId, setDeployingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (presets.length === 0) return null;

  const handleClick = async (presetId: string): Promise<void> => {
    if (deployingId !== null) return;
    setDeployingId(presetId);
    setError(null);
    try {
      await onDeployPreset(presetId);
    } catch (err: unknown) {
      setError(describeError(err));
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
                disabled={deployingId !== null}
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
