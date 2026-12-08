import { useEffect, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { CreateOrganizationInput } from '../../api/nativeOrganizationCommands';
import type { NativeOrganizationLedger } from '../../api/nativeOrganizationTypes';
import type { ScheduledJobItem } from '../../api/types';
import {
  TW_BTN_PRIMARY,
  TW_BTN_SECONDARY,
  TW_CARD,
  TW_MODAL_BACKDROP,
} from '../../styles/twTokens';
import { AlertIcon, CloseIcon, OrganizationHierarchyIcon, PlusIcon, RefreshIcon } from '../icons/MonolineIcons';
import type { AgentProfileView } from '../types/uiModels';
import { CreateOrganizationFlow } from './CreateOrganizationFlow';
import { OrganizationCapacityStrip } from './OrganizationCapacityStrip';
import { OrganizationLeadershipTab } from './OrganizationLeadershipTab';
import { describeOrganizationError } from './organizationLedgerUi';
import type { TeamLaunchDagRequest } from './organizationTeamExecution';
import type { ScheduleTeamTarget } from './scheduledFormHelpers';
import type { OrganizationTeamActions } from './OrganizationTeamCard';
import { OrganizationTeamsTab } from './OrganizationTeamsTab';
import type { OrganizationProjectOption } from './TeamDagLaunchForm';
import { TeamBuilderForm } from './TeamBuilderForm';
import type { NativeOrganizationsController } from './useNativeOrganizations';

export interface OrganizationModeViewProps {
  readonly organizations: NativeOrganizationsController;
  readonly profiles: readonly AgentProfileView[];
  readonly projects: readonly OrganizationProjectOption[];
  /** The sidebar project, used only as the default target of a team-staffed run. */
  readonly defaultProjectId: string | null;
  readonly onOpenCreateProject: () => void;
  readonly onLaunchTeamDag: (request: TeamLaunchDagRequest) => Promise<void>;
  /** Schedules, to show what already runs as each team. */
  readonly schedules?: readonly ScheduledJobItem[] | undefined;
  /** Opens the Scheduled view's create form for a team. */
  readonly onScheduleTeam?: ((target: ScheduleTeamTarget) => void) | undefined;
}

type OrganizationTab = 'teams' | 'leadership';

const TABS = [
  { id: 'teams', labelKey: 'organization.view.tabTeams' },
  { id: 'leadership', labelKey: 'organization.view.tabLeadership' },
] as const satisfies readonly { readonly id: OrganizationTab; readonly labelKey: string }[];

function CreatedNotice({ onFormTeam }: { readonly onFormTeam: () => void }): ReactElement {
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
  readonly onSubmit: OrganizationModeViewProps['organizations']['createTeam'];
  readonly onClose: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const { onClose } = props;
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [onClose]);
  return (
    <div className={TW_MODAL_BACKDROP}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t('organization.teamBuilder.aria')}
        className="w-full max-w-2xl max-h-[85vh] overflow-y-auto codex-scroll rounded-3xl border border-[var(--border)] bg-[var(--card)] p-6 shadow-[var(--shadow-modal)] space-y-4"
      >
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-[var(--foreground)]">{t('organization.teamBuilder.aria')}</h3>
          <button type="button" aria-label={t('organization.teamBuilder.close')} onClick={onClose} className="p-1 rounded-full hover:bg-[var(--secondary)] text-[var(--muted-foreground)]">
            <CloseIcon className="w-4 h-4" />
          </button>
        </div>
        <TeamBuilderForm
          ledger={props.ledger}
          profiles={props.profiles}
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

function OrganizationViewHeader({
  controller,
  showOrganizationControls,
  onSelect,
  onNew,
}: {
  readonly controller: NativeOrganizationsController;
  readonly showOrganizationControls: boolean;
  readonly onSelect: (organizationId: string) => void;
  readonly onNew: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const { organizations, loading, selectedOrganizationId } = controller;
  return (
    <header className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-[var(--card-border)]">
      <div className="space-y-1">
        <h2 className="text-base font-semibold text-[var(--foreground)]">{t('pages.organizationTitle')}</h2>
        <p className="text-xs text-[var(--muted-foreground)]">{t('organization.view.subtitle')}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {showOrganizationControls ? (
          <select
            aria-label={t('organization.view.selectorLabel')}
            data-testid="org-selector"
            value={selectedOrganizationId ?? ''}
            onChange={(event) => {
              onSelect(event.target.value);
            }}
            className="w-56 px-3 py-1.5 rounded-xl border border-[var(--border)] bg-[var(--background)] text-xs text-[var(--foreground)]"
          >
            {(organizations ?? []).map((org) => (
              <option key={org.organizationId} value={org.organizationId}>
                {org.state === 'ARCHIVED' ? `${org.displayName} (${t('organization.view.archived')})` : org.displayName}
              </option>
            ))}
          </select>
        ) : null}
        <button type="button" onClick={() => void controller.refresh()} disabled={loading} className={TW_BTN_SECONDARY}>
          <RefreshIcon className="w-3.5 h-3.5" />
          <span>{t(loading ? 'common.loading' : 'common.refresh')}</span>
        </button>
        {showOrganizationControls ? (
          <button type="button" onClick={onNew} className={TW_BTN_SECONDARY}>
            <PlusIcon className="w-3.5 h-3.5" />
            <span>{t('organization.view.newOrganization')}</span>
          </button>
        ) : null}
      </div>
    </header>
  );
}

/** Organization screen: native organizations, independent of the sidebar project. */
export function OrganizationModeView({
  organizations: controller,
  profiles,
  projects,
  defaultProjectId,
  onOpenCreateProject,
  onLaunchTeamDag,
  schedules,
  onScheduleTeam,
}: OrganizationModeViewProps): ReactElement {
  const { t } = useTranslation();
  const [creating, setCreating] = useState(false);
  const [createdId, setCreatedId] = useState<string | null>(null);
  const [builderOpen, setBuilderOpen] = useState(false);
  const [tab, setTab] = useState<OrganizationTab>('teams');
  const { organizations, ledger, loading, failure } = controller;
  const readOnly = ledger?.organization.state !== 'ACTIVE';
  const hasOrganizations = organizations !== null && organizations.length > 0;
  const showEmpty = !creating && organizations !== null && organizations.length === 0;
  const actions: OrganizationTeamActions = {
    addMember: controller.addMember,
    removeMember: controller.removeMember,
    retireTeam: controller.retireTeam,
    launchTeamDag: onLaunchTeamDag,
  };

  const handleCreate = async (input: CreateOrganizationInput): Promise<void> => {
    const created = await controller.createOrganization(input);
    setCreatedId(created.organizationId);
    setCreating(false);
    setTab('teams');
  };

  return (
    <section aria-label={t('organization.view.aria')} className="flex-1 overflow-y-auto codex-scroll">
      <div className="w-full px-8 py-6 space-y-5">
        <OrganizationViewHeader
          controller={controller}
          showOrganizationControls={hasOrganizations && !creating}
          onSelect={(organizationId) => {
            setCreatedId(null);
            controller.selectOrganization(organizationId);
          }}
          onNew={() => { setCreating(true); }}
        />

        {failure !== null ? (
          <div role="alert" className="flex items-start gap-2 px-3.5 py-2.5 rounded-xl border border-[var(--error)]/30 bg-[var(--error-soft)] text-xs text-[var(--error)]">
            <AlertIcon className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            <span>{t('organization.view.loadFailed', { reason: describeOrganizationError(t, failure.cause) })}</span>
          </div>
        ) : null}

        {organizations === null && loading ? (
          <p className="text-xs text-[var(--muted-foreground)]">{t('organization.view.loading')}</p>
        ) : null}

        {creating ? (
          <CreateOrganizationFlow
            profiles={profiles}
            onCreate={handleCreate}
            onCancel={hasOrganizations ? () => { setCreating(false); } : undefined}
          />
        ) : null}
        {showEmpty ? <EmptyOrganizations onCreate={() => { setCreating(true); }} /> : null}

        {!creating && ledger !== null ? (
          <div className="space-y-5">
            {createdId === ledger.organization.organizationId && ledger.teams.length === 0 ? (
              <CreatedNotice onFormTeam={() => { setBuilderOpen(true); }} />
            ) : null}
            {readOnly ? (
              <p className="text-xs text-[var(--muted-foreground)]">{t('organization.view.archivedNotice')}</p>
            ) : null}
            <OrganizationCapacityStrip ledger={ledger} profiles={profiles} />
            <div role="tablist" aria-label={t('organization.view.tabsAria')} className="flex flex-wrap items-center gap-1 border-b border-[var(--card-border)]">
              {TABS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  id={`org-tab-${item.id}`}
                  aria-selected={tab === item.id}
                  aria-controls={`org-panel-${item.id}`}
                  onClick={() => { setTab(item.id); }}
                  className={
                    tab === item.id
                      ? 'px-3.5 py-2 text-xs font-semibold text-[var(--foreground)] border-b-2 border-[var(--foreground)] -mb-px'
                      : 'px-3.5 py-2 text-xs font-medium text-[var(--muted-foreground)] hover:text-[var(--foreground)] border-b-2 border-transparent -mb-px transition-colors duration-150'
                  }
                >
                  {t(item.labelKey)}
                </button>
              ))}
            </div>
            <div role="tabpanel" id={`org-panel-${tab}`} aria-labelledby={`org-tab-${tab}`}>
              {tab === 'teams' ? (
                <OrganizationTeamsTab
                  ledger={ledger}
                  profiles={profiles}
                  projects={projects}
                  defaultProjectId={defaultProjectId}
                  readOnly={readOnly}
                  actions={actions}
                  onOpenBuilder={() => { setBuilderOpen(true); }}
                  onOpenCreateProject={onOpenCreateProject}
                  schedules={schedules}
                  onScheduleTeam={onScheduleTeam}
                />
              ) : (
                <OrganizationLeadershipTab ledger={ledger} profiles={profiles} />
              )}
            </div>
          </div>
        ) : null}
      </div>

      {builderOpen && ledger !== null && !readOnly ? (
        <TeamBuilderDialog
          ledger={ledger}
          profiles={profiles}
          onSubmit={controller.createTeam}
          onClose={() => { setBuilderOpen(false); }}
        />
      ) : null}
    </section>
  );
}
