import { useEffect, useState, type ReactElement, type ReactNode } from 'react';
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
import { OrganizationMissionsTab } from './missions/OrganizationMissionsTab';
import { OrganizationGovernanceTab } from './governance/OrganizationGovernanceTab';
import type { TeamLaunchDagRequest } from './organizationTeamExecution';
import type { ScheduleTeamTarget } from './scheduledFormHelpers';
import type { OrganizationTeamActions } from './OrganizationTeamCard';
import { OrganizationTeamsTab, type OrganizationTeamsTabProps } from './OrganizationTeamsTab';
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

type OrganizationTab = 'teams' | 'leadership' | 'missions' | 'governance';

const TABS = [
  { id: 'teams', labelKey: 'organization.view.tabTeams' },
  { id: 'leadership', labelKey: 'organization.view.tabLeadership' },
  { id: 'missions', labelKey: 'organizationMission.tab' },
  { id: 'governance', labelKey: 'organizationGovernance.tab' },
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
  onRefresh,
}: {
  readonly controller: NativeOrganizationsController;
  readonly showOrganizationControls: boolean;
  readonly onSelect: (organizationId: string) => void;
  readonly onNew: () => void;
  readonly onRefresh: () => void;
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
        <button type="button" onClick={onRefresh} disabled={loading} className={TW_BTN_SECONDARY}>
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

function OrganizationTabPanel(props: {
  readonly tab: OrganizationTab;
  readonly ledger: NativeOrganizationLedger;
  readonly readOnly: boolean;
  readonly refreshTick: number;
  readonly controller: NativeOrganizationsController;
  readonly teamsTab: Omit<OrganizationTeamsTabProps, 'ledger' | 'readOnly'>;
}): ReactElement {
  const { tab, ledger, readOnly } = props;
  if (tab === 'teams') return <OrganizationTeamsTab ledger={ledger} readOnly={readOnly} {...props.teamsTab} />;
  if (tab === 'leadership') return <OrganizationLeadershipTab ledger={ledger} profiles={props.teamsTab.profiles} />;
  if (tab === 'governance') {
    return (
      <OrganizationGovernanceTab
        ledger={ledger}
        profiles={props.teamsTab.profiles}
        access={props.controller.governance}
        readOnly={readOnly}
        refreshTick={props.refreshTick}
      />
    );
  }
  return (
    <OrganizationMissionsTab
      ledger={ledger}
      profiles={props.teamsTab.profiles}
      access={props.controller.missions}
      readOnly={readOnly}
      refreshTick={props.refreshTick}
    />
  );
}

function OrganizationLoadNotices({ controller }: { readonly controller: NativeOrganizationsController }): ReactElement {
  const { t } = useTranslation();
  const { organizations, loading, failure } = controller;
  return (
    <>
      {failure !== null ? (
        <div role="alert" className="flex items-start gap-2 px-3.5 py-2.5 rounded-xl border border-[var(--error)]/30 bg-[var(--error-soft)] text-xs text-[var(--error)]">
          <AlertIcon className="w-3.5 h-3.5 shrink-0 mt-0.5" />
          <span>{t('organization.view.loadFailed', { reason: describeOrganizationError(t, failure.cause) })}</span>
        </div>
      ) : null}
      {organizations === null && loading ? (
        <p className="text-xs text-[var(--muted-foreground)]">{t('organization.view.loading')}</p>
      ) : null}
    </>
  );
}

function OrganizationLedgerSection(props: {
  readonly ledger: NativeOrganizationLedger;
  readonly profiles: readonly AgentProfileView[];
  readonly readOnly: boolean;
  readonly justCreated: boolean;
  readonly tab: OrganizationTab;
  readonly onTab: (tab: OrganizationTab) => void;
  readonly onFormTeam: () => void;
  readonly children: ReactNode;
}): ReactElement {
  const { t } = useTranslation();
  const { ledger, tab } = props;
  return (
    <div className="space-y-5">
      {props.justCreated && ledger.teams.length === 0 ? <CreatedNotice onFormTeam={props.onFormTeam} /> : null}
      {props.readOnly ? (
        <p className="text-xs text-[var(--muted-foreground)]">{t('organization.view.archivedNotice')}</p>
      ) : null}
      <OrganizationCapacityStrip ledger={ledger} profiles={props.profiles} />
      <div role="tablist" aria-label={t('organization.view.tabsAria')} className="flex flex-wrap items-center gap-1 border-b border-[var(--card-border)]">
        {TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            id={`org-tab-${item.id}`}
            aria-selected={tab === item.id}
            aria-controls={`org-panel-${item.id}`}
            onClick={() => { props.onTab(item.id); }}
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
        {props.children}
      </div>
    </div>
  );
}

/** The team builder, while open on an organization that can change. */
function TeamBuilderHost(props: {
  readonly open: boolean;
  readonly ledger: NativeOrganizationLedger | null;
  readonly readOnly: boolean;
  readonly profiles: readonly AgentProfileView[];
  readonly onSubmit: OrganizationModeViewProps['organizations']['createTeam'];
  readonly onClose: () => void;
}): ReactElement | null {
  if (!props.open || props.ledger === null || props.readOnly) return null;
  return <TeamBuilderDialog ledger={props.ledger} profiles={props.profiles} onSubmit={props.onSubmit} onClose={props.onClose} />;
}

/** The create flow while creating, else the empty-state invitation when there is no organization. */
function OrganizationCreateArea(props: {
  readonly creating: boolean;
  readonly organizationCount: number | null;
  readonly profiles: readonly AgentProfileView[];
  readonly onCreate: (input: CreateOrganizationInput) => Promise<void>;
  readonly onStart: () => void;
  readonly onCancel: () => void;
}): ReactElement | null {
  const { creating, organizationCount } = props;
  if (creating) {
    const canCancel = organizationCount !== null && organizationCount > 0;
    return (
      <CreateOrganizationFlow profiles={props.profiles} onCreate={props.onCreate} onCancel={canCancel ? props.onCancel : undefined} />
    );
  }
  return organizationCount === 0 ? <EmptyOrganizations onCreate={props.onStart} /> : null;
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
  const [refreshTick, setRefreshTick] = useState(0);
  const { organizations, ledger } = controller;
  const readOnly = ledger?.organization.state !== 'ACTIVE';
  const hasOrganizations = organizations !== null && organizations.length > 0;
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
          onRefresh={() => {
            void controller.refresh();
            setRefreshTick((tick) => tick + 1);
          }}
        />

        <OrganizationLoadNotices controller={controller} />

        <OrganizationCreateArea
          creating={creating}
          organizationCount={organizations?.length ?? null}
          profiles={profiles}
          onCreate={handleCreate}
          onStart={() => { setCreating(true); }}
          onCancel={() => { setCreating(false); }}
        />

        {!creating && ledger !== null ? (
          <OrganizationLedgerSection
            ledger={ledger}
            profiles={profiles}
            readOnly={readOnly}
            justCreated={createdId === ledger.organization.organizationId}
            tab={tab}
            onTab={setTab}
            onFormTeam={() => { setBuilderOpen(true); }}
          >
            <OrganizationTabPanel
              tab={tab}
              ledger={ledger}
              readOnly={readOnly}
              refreshTick={refreshTick}
              controller={controller}
              teamsTab={{
                profiles,
                projects,
                defaultProjectId,
                actions,
                onOpenBuilder: () => { setBuilderOpen(true); },
                onOpenCreateProject,
                schedules,
                onScheduleTeam,
              }}
            />
          </OrganizationLedgerSection>
        ) : null}
      </div>

      <TeamBuilderHost
        open={builderOpen}
        ledger={ledger}
        readOnly={readOnly}
        profiles={profiles}
        onSubmit={controller.createTeam}
        onClose={() => { setBuilderOpen(false); }}
      />
    </section>
  );
}
