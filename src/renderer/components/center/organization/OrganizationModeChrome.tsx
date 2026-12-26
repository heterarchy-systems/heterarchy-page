import { useEffect, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { CreateOrganizationInput } from '../../../api/nativeOrganizationCommands';
import type { NativeOrganizationLedger } from '../../../api/nativeOrganizationTypes';
import type { ComposerApprovalMode } from '../../../api/types';
import type { OrganizationCollabCandidateIntentClient } from './organizationCollabCandidateIntentClient';
import { TW_BTN_PRIMARY, TW_BTN_SECONDARY, TW_CARD, TW_MODAL_BACKDROP } from '../../../styles/twTokens';
import { McpQuickConnectTrigger } from '../../common/mcp-quick/McpQuickConnectTrigger';
import { AlertIcon, CloseIcon, OrganizationHierarchyIcon, PlusIcon, RefreshIcon } from '../../icons/MonolineIcons';
import type { AgentProfileView, WorkspaceSkillView } from '../../types/uiModels';
import { CreateOrganizationFlow } from '../CreateOrganizationFlow';
import { TeamBuilderForm } from '../TeamBuilderForm';
import { describeOrganizationError } from '../organizationLedgerUi';
import type { NativeOrganizationsController } from '../useNativeOrganizations';
import { OrganizationCollabLaunchModal } from './OrganizationCollabLaunchModal';
import type { OrganizationMultiTeamLaunchRequest } from './organizationViewContracts';

export function CreatedNotice({ onFormTeam }: { readonly onFormTeam: () => void }): ReactElement {
  const { t } = useTranslation();
  return (
    <div role="status" data-testid="org-created-notice" className={`${TW_CARD} flex flex-wrap items-center justify-between gap-3 px-4 py-3`}>
      <div className="space-y-0.5">
        <div className="text-sm font-semibold text-[var(--foreground)]">{t('organization.create.created')}</div>
        <p className="text-xs text-[var(--muted-foreground)]">{t('organization.create.nextStep')}</p>
      </div>
      <button type="button" onClick={onFormTeam} className={TW_BTN_PRIMARY}>
        <PlusIcon className="w-3.5 h-3.5" />
        <span>{t('organization.create.formFirstTeam')}</span>
      </button>
    </div>
  );
}

function EmptyOrganizations({ onCreate }: { readonly onCreate: () => void }): ReactElement {
  const { t } = useTranslation();
  return (
    <div data-testid="org-empty-state" className={`${TW_CARD} mx-auto max-w-xl p-8 text-center space-y-3`}>
      <div className="w-9 h-9 mx-auto rounded-xl bg-[var(--secondary)] flex items-center justify-center text-[var(--muted-foreground)]">
        <OrganizationHierarchyIcon className="w-4 h-4" />
      </div>
      <h3 className="text-base font-semibold text-[var(--foreground)]">{t('organization.empty.title')}</h3>
      <p className="text-xs text-[var(--muted-foreground)] leading-relaxed">{t('organization.empty.body')}</p>
      <button type="button" onClick={onCreate} className={TW_BTN_PRIMARY}>
        <PlusIcon className="w-3.5 h-3.5" />
        <span>{t('organization.empty.action')}</span>
      </button>
    </div>
  );
}

function TeamBuilderDialog(props: {
  readonly ledger: NativeOrganizationLedger;
  readonly profiles: readonly AgentProfileView[];
  readonly availableSkills?: readonly WorkspaceSkillView[] | undefined;
  readonly onSubmit: NativeOrganizationsController['createTeam'];
  readonly onClose: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const { onClose } = props;
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => { window.removeEventListener('keydown', handleKeyDown); };
  }, [onClose]);
  return (
    <div className={TW_MODAL_BACKDROP}>
      <div role="dialog" aria-modal="true" aria-label={t('organization.teamBuilder.aria')} className="w-full max-w-2xl max-h-[85vh] overflow-y-auto codex-scroll rounded-3xl border border-[var(--border)] bg-[var(--card)] p-6 shadow-[var(--shadow-modal)] space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-[var(--foreground)]">{t('organization.teamBuilder.aria')}</h3>
          <button type="button" aria-label={t('organization.teamBuilder.close')} onClick={onClose} className="p-1 rounded-full hover:bg-[var(--secondary)] text-[var(--muted-foreground)]">
            <CloseIcon className="w-4 h-4" />
          </button>
        </div>
        <TeamBuilderForm
          ledger={props.ledger}
          profiles={props.profiles}
          availableSkills={props.availableSkills}
          onCancel={onClose}
          onSubmit={async (input) => {
            await props.onSubmit(input);
            onClose();
          }}
        />
      </div>
    </div>
  );
}

export function OrganizationViewHeader({
  loading,
  onRefresh,
  onSaveOrganizationPreset,
  savingPreset = false,
  savedPresetNotice = null,
  workspaceId,
  gatewayUrl,
  online = true,
}: {
  readonly loading: boolean;
  readonly onRefresh: () => void;
  readonly onSaveOrganizationPreset?: (() => void) | undefined;
  readonly savingPreset?: boolean | undefined;
  readonly savedPresetNotice?: string | null | undefined;
  readonly workspaceId?: string | null | undefined;
  readonly gatewayUrl?: string | undefined;
  readonly online?: boolean | undefined;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <header className="space-y-2 pb-1">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-0.5">
          <h2 className="text-base font-semibold text-[var(--foreground)]">{t('pages.organizationTitle')}</h2>
          <p className="text-xs text-[var(--muted-foreground)]">{t('organization.view.subtitle')}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <McpQuickConnectTrigger
            workspaceId={workspaceId}
            gatewayUrl={gatewayUrl}
            online={online}
            placement="bottom-right"
            testId="org-mcp-quick-trigger"
          />
          {onSaveOrganizationPreset !== undefined ? (
            <button
              type="button"
              data-testid="org-save-preset-btn"
              onClick={onSaveOrganizationPreset}
              disabled={savingPreset || loading}
              className={TW_BTN_SECONDARY}
            >
              <span>{t(savingPreset ? 'organization.view.savingOrgPreset' : 'organization.view.saveOrgPreset')}</span>
            </button>
          ) : null}
          <button type="button" onClick={onRefresh} disabled={loading} className={TW_BTN_SECONDARY}>
            <RefreshIcon className="w-3.5 h-3.5" />
            <span>{t(loading ? 'common.loading' : 'common.refresh')}</span>
          </button>
        </div>
      </div>
      {savedPresetNotice !== null ? (
        <p role="status" data-testid="org-saved-preset-notice" className="text-xs text-[var(--muted-foreground)]">
          {savedPresetNotice}
        </p>
      ) : null}
    </header>
  );
}

export function OrganizationLoadNotices({ controller }: { readonly controller: NativeOrganizationsController }): ReactElement {
  const { t } = useTranslation();
  const { projectOrganization, loading, failure } = controller;
  return (
    <>
      {failure !== null ? (
        <div role="alert" className="flex items-start gap-2 px-3.5 py-2.5 rounded-xl border border-[var(--error)]/30 bg-[var(--error-soft)] text-xs text-[var(--error)]">
          <AlertIcon className="w-3.5 h-3.5 shrink-0 mt-0.5" />
          <span>{t('organization.view.loadFailed', { reason: describeOrganizationError(t, failure.cause) })}</span>
        </div>
      ) : null}
      {projectOrganization === null && loading ? (
        <p className="text-xs text-[var(--muted-foreground)]">{t('organization.view.loading')}</p>
      ) : null}
    </>
  );
}

export function OrganizationModalsHost(props: {
  readonly builderOpen: boolean;
  readonly collabOpen: boolean;
  readonly ledger: NativeOrganizationLedger | null;
  readonly readOnly: boolean;
  readonly profiles: readonly AgentProfileView[];
  readonly candidateClient?: OrganizationCollabCandidateIntentClient | undefined;
  readonly workspaceId?: string | null | undefined;
  readonly approvalMode?: ComposerApprovalMode | undefined;
  readonly availableSkills?: readonly WorkspaceSkillView[] | undefined;
  readonly onCreateTeam: NativeOrganizationsController['createTeam'];
  readonly onCloseBuilder: () => void;
  readonly onSubmitCollab: (request: OrganizationMultiTeamLaunchRequest) => Promise<void>;
  readonly onCloseCollab: () => void;
}): ReactElement | null {
  if (props.ledger === null || props.readOnly) return null;
  return (
    <>
      {props.builderOpen ? (
        <TeamBuilderDialog
          ledger={props.ledger}
          profiles={props.profiles}
          availableSkills={props.availableSkills}
          onSubmit={props.onCreateTeam}
          onClose={props.onCloseBuilder}
        />
      ) : null}
      <OrganizationCollabLaunchModal
        open={props.collabOpen}
        ledger={props.ledger}
        profiles={props.profiles}
        candidateClient={props.candidateClient}
        workspaceId={props.workspaceId}
        approvalMode={props.approvalMode}
        onSubmit={props.onSubmitCollab}
        onClose={props.onCloseCollab}
      />
    </>
  );
}

export function OrganizationCreateArea(props: {
  readonly profiles: readonly AgentProfileView[];
  readonly onCreate: (input: CreateOrganizationInput) => Promise<void>;
  readonly startOpen?: boolean | undefined;
  readonly onCancelCreate?: (() => void) | undefined;
}): ReactElement {
  const [creating, setCreating] = useState(false);
  if (props.startOpen === true || creating) {
    return (
      <CreateOrganizationFlow
        profiles={props.profiles}
        onCreate={props.onCreate}
        onCancel={() => {
          setCreating(false);
          props.onCancelCreate?.();
        }}
      />
    );
  }
  return <EmptyOrganizations onCreate={() => { setCreating(true); }} />;
}
