import { useState, type MouseEvent, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { CliEngine, ExecutionPreference, UpdateProfileConfigRequest } from '../../api/types';
import {
  AntigravityBadgeIcon,
  CheckIcon,
  ClaudeBadgeIcon,
  CodexBadgeIcon,
} from '../icons/MonolineIcons';
import { TW_CARD, TW_FOCUS_RING, TW_SUB_CARD } from '../../styles/twTokens';
import type { AgentProfileView } from '../types/uiModels';
import {
  normalizePersonaSkillId,
  type PersonaSkillOptionGroups,
} from './personaSkillOptions';
import { ProfilePersonaInlineEditor } from './ProfilePersonaInlineEditor';

export interface AgentProfileViewItem extends AgentProfileView {
  readonly executionPreference?: ExecutionPreference | null | undefined;
}

const EMPTY_SKILL_GROUPS: PersonaSkillOptionGroups = {
  personaSkills: [],
  otherSkills: [],
  allIds: new Set(),
};

interface AgentProfileCardProps {
  readonly profile: AgentProfileViewItem;
  readonly index: number;
  readonly isSelected: boolean;
  readonly isChecked: boolean;
  readonly selectMode: boolean;
  readonly skillGroups?: PersonaSkillOptionGroups | undefined;
  readonly onSelectProfile: (profileId: string) => void;
  readonly onToggleChecked: (profileId: string, index: number, shiftKey: boolean) => void;
  readonly onUpdateProfile?:
    | ((profileId: string, req: UpdateProfileConfigRequest) => void | Promise<void>)
    | undefined;
  readonly onRetireProfile?: ((profileId: string, revision: number) => void) | undefined;
}

interface ResolvedExecutionSummary {
  readonly cliEngine: CliEngine;
  readonly isExplicitPreference: boolean;
  readonly preferredModel: string;
  readonly preferredReasoning: string;
  readonly capabilities: readonly string[];
  readonly rolePromptDigestHex: string | null;
}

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
  if (
    lowerModel.startsWith('agy/') ||
    lowerModel.startsWith('gemini') ||
    lowerModel.includes('agy')
  ) {
    return 'agy';
  }
  if (lowerModel.startsWith('claude')) {
    return 'claude';
  }
  return 'codex';
}

function resolveExecutionSummary(
  profile: AgentProfileViewItem,
  defaultModelLabel: string,
): ResolvedExecutionSummary {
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

function ProfileExecutionSummaryBox({
  profileId,
  summary,
}: {
  readonly profileId: string;
  readonly summary: ResolvedExecutionSummary;
}): ReactElement {
  const { t } = useTranslation();

  return (
    <span
      data-testid={`profile-exec-pref-${profileId}`}
      className={`block ${TW_SUB_CARD} p-2.5 space-y-2`}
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
          {summary.isExplicitPreference
            ? 'ExecutionPreference'
            : t('admin.profiles.defaultFallback')}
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
          <span className="block text-[var(--muted-foreground)]">
            {t('admin.profiles.reasoningShort')}
          </span>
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
          <span className="font-mono text-[11px] text-[var(--muted-foreground)]">
            {t('admin.profiles.noCapabilities')}
          </span>
        )}
        {summary.rolePromptDigestHex !== null ? (
          <span className="ml-auto font-mono text-[11px] text-[var(--muted-foreground)]">
            {`sha256:${summary.rolePromptDigestHex.slice(0, 8)}`}
          </span>
        ) : null}
      </span>
    </span>
  );
}

function ProfileSelectCheckbox({ checked }: { readonly checked: boolean }): ReactElement {
  return (
    <span
      aria-hidden="true"
      className={
        checked
          ? 'size-4 rounded border border-[var(--primary)] bg-[var(--primary)] text-[var(--primary-foreground)] flex items-center justify-center shrink-0'
          : 'size-4 rounded border border-[var(--border)] bg-[var(--card)] flex items-center justify-center shrink-0'
      }
    >
      {checked ? <CheckIcon className="w-2.5 h-2.5" /> : null}
    </span>
  );
}

function AgentProfileCardFooter({
  profile,
  editingPersona,
  skillGroups,
  onStartEdit,
  onStopEdit,
  onUpdateProfile,
  onRetireProfile,
}: {
  readonly profile: AgentProfileViewItem;
  readonly editingPersona: boolean;
  readonly skillGroups: PersonaSkillOptionGroups;
  readonly onStartEdit: () => void;
  readonly onStopEdit: () => void;
  readonly onUpdateProfile?:
    | ((profileId: string, req: UpdateProfileConfigRequest) => void | Promise<void>)
    | undefined;
  readonly onRetireProfile?: ((profileId: string, revision: number) => void) | undefined;
}): ReactElement | null {
  const { t } = useTranslation();
  if (onUpdateProfile === undefined && onRetireProfile === undefined) return null;
  if (editingPersona && onUpdateProfile !== undefined) {
    return (
      <ProfilePersonaInlineEditor
        profile={profile}
        skillGroups={skillGroups}
        onSave={onUpdateProfile}
        onCancel={onStopEdit}
      />
    );
  }
  return (
    <div className="flex flex-wrap items-center justify-end gap-1.5">
      {onUpdateProfile !== undefined ? (
        <button
          type="button"
          data-testid={`edit-profile-persona-${profile.profileId}`}
          aria-label={t('admin.profiles.editPersonaAria', { name: profile.displayName })}
          onClick={onStartEdit}
          className={`px-2.5 py-1 rounded-full border border-[var(--card-border)] text-xs font-medium text-[var(--foreground)] hover:bg-[var(--secondary)] transition-colors duration-150 cursor-pointer ${TW_FOCUS_RING}`}
        >
          {t('admin.profiles.editPersona')}
        </button>
      ) : null}
      {onRetireProfile !== undefined ? (
        <button
          type="button"
          aria-label={t('admin.profiles.deleteAria', { name: profile.displayName })}
          onClick={() => {
            onRetireProfile(profile.profileId, profile.revision);
          }}
          className={`px-2.5 py-1 rounded-full border border-[var(--card-border)] text-xs font-medium text-[var(--error)] hover:bg-[var(--error-soft)] transition-colors duration-150 cursor-pointer ${TW_FOCUS_RING}`}
        >
          {t('admin.profiles.delete')}
        </button>
      ) : null}
    </div>
  );
}

/** Single Agent Profile directory card with selection, execution preference summary, and retire action. */
export function AgentProfileCard({
  profile,
  index,
  isSelected,
  isChecked,
  selectMode,
  skillGroups = EMPTY_SKILL_GROUPS,
  onSelectProfile,
  onToggleChecked,
  onUpdateProfile,
  onRetireProfile,
}: AgentProfileCardProps): ReactElement {
  const { t } = useTranslation();
  const [editingPersona, setEditingPersona] = useState(false);
  const summary = resolveExecutionSummary(profile, t('admin.profiles.defaultModel'));
  const highlighted = selectMode ? isChecked : isSelected;
  const personaSkillId = normalizePersonaSkillId(profile.personaSkillId);

  return (
    <div
      className={
        highlighted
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
            onToggleChecked(profile.profileId, index, event.shiftKey);
            return;
          }
          onSelectProfile(profile.profileId);
        }}
        className={`w-full text-left space-y-2.5 cursor-pointer rounded-xl ${TW_FOCUS_RING}`}
      >
        <span className="flex items-center justify-between gap-2">
          <span className="min-w-0 flex items-center gap-2">
            {selectMode ? <ProfileSelectCheckbox checked={isChecked} /> : null}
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

        {personaSkillId !== null ? (
          <span className="flex flex-wrap items-center gap-1.5">
            <span
              data-testid={`profile-persona-badge-${profile.profileId}`}
              className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[var(--link-soft)] text-[11px] font-medium text-[var(--link)]"
            >
              <span>{t('admin.profiles.personaBadgePrefix')}</span>
              <span className="font-mono">{personaSkillId}</span>
            </span>
          </span>
        ) : null}

        <ProfileExecutionSummaryBox profileId={profile.profileId} summary={summary} />
      </button>

      {!selectMode ? (
        <AgentProfileCardFooter
          profile={profile}
          editingPersona={editingPersona}
          skillGroups={skillGroups}
          onStartEdit={() => {
            setEditingPersona(true);
          }}
          onStopEdit={() => {
            setEditingPersona(false);
          }}
          onUpdateProfile={onUpdateProfile}
          onRetireProfile={onRetireProfile}
        />
      ) : null}
    </div>
  );
}
