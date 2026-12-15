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
import type { AgentProfileView, WorkspaceSkillView } from '../types/uiModels';
import { CreateOrganizationFlow } from './CreateOrganizationFlow';
import { OrganizationCapacityStrip } from './OrganizationCapacityStrip';
import { OrganizationLeadershipTab } from './OrganizationLeadershipTab';
import type { OrganizationGovernanceFocus } from '../../app/ownerDecisionInboxState';
import { describeOrganizationError } from './organizationLedgerUi';
import { OrganizationMissionsTab } from './missions/OrganizationMissionsTab';
import type { OrganizationMissionFocus } from './missions/useTeamMissions';
import { OrganizationGovernanceTab } from './governance/OrganizationGovernanceTab';
import type { TeamLaunchDagRequest } from './organizationTeamExecution';
import type { ScheduleTeamTarget } from './scheduledFormHelpers';
import type { OrganizationTeamActions } from './OrganizationTeamCard';
import { OrganizationTeamsTab, type OrganizationTeamsTabProps } from './OrganizationTeamsTab';
import { TeamBuilderForm } from './TeamBuilderForm';
import type { NativeOrganizationsController } from './useNativeOrganizations';

export interface OrganizationModeViewProps {
  readonly organizations: NativeOrganizationsController;
  readonly profiles: readonly AgentProfileView[];
  readonly availableSkills?: readonly WorkspaceSkillView[] | undefined;
  readonly onLaunchTeamDag: (request: TeamLaunchDagRequest) => Promise<void>;
  /** The project's schedules, to show what already runs as each team. */
  readonly schedules?: readonly ScheduledJobItem[] | undefined;
  /** Opens the Scheduled view's create form for a team. */
  readonly onScheduleTeam?: ((target: ScheduleTeamTarget) => void) | undefined;
  readonly governanceFocus?: OrganizationGovernanceFocus | null | undefined;
  readonly onGovernanceFocusConsumed?: (() => void) | undefined;
  readonly missionFocus?: OrganizationMissionFocus | null | undefined;
  readonly onMissionFocusConsumed?: (() => void) | undefined;
}

type OrganizationTab = 'teams' | 'leadership' | 'missions' | 'governance';

function resolveInitialOrganizationTab(
  governanceFocus: OrganizationGovernanceFocus | null,
  missionFocus: OrganizationMissionFocus | null,
): OrganizationTab {
  if (governanceFocus !== null) return 'governance';
  if (missionFocus !== null) return 'missions';
  return 'teams';
}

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
  readonly availableSkills?: readonly WorkspaceSkillView[] | undefined;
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

function OrganizationViewHeader({
  loading,
  onRefresh,
}: {
  readonly loading: boolean;
  readonly onRefresh: () => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <header className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-[var(--card-border)]">
      <div className="space-y-1">
        <h2 className="text-base font-semibold text-[var(--foreground)]">{t('pages.organizationTitle')}</h2>
        <p className="text-xs text-[var(--muted-foreground)]">{t('organization.view.subtitle')}</p>
      </div>
      <button type="button" onClick={onRefresh} disabled={loading} className={TW_BTN_SECONDARY}>
        <RefreshIcon className="w-3.5 h-3.5" />
        <span>{t(loading ? 'common.loading' : 'common.refresh')}</span>
      </button>
    </header>
  );
}

function OrganizationTabPanel(props: {
  readonly tab: OrganizationTab;
  readonly ledger: NativeOrganizationLedger;
  readonly readOnly: boolean;
  readonly refreshTick: number;
  readonly governanceFocus: OrganizationGovernanceFocus | null;
  readonly missionFocus: OrganizationMissionFocus | null;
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
        governanceFocus={props.governanceFocus}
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
      missionFocus={props.missionFocus}
    />
  );
}

function OrganizationLoadNotices({ controller }: { readonly controller: NativeOrganizationsController }): ReactElement {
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
  readonly availableSkills?: readonly WorkspaceSkillView[] | undefined;
  readonly onSubmit: OrganizationModeViewProps['organizations']['createTeam'];
  readonly onClose: () => void;
}): ReactElement | null {
  if (!props.open || props.ledger === null || props.readOnly) return null;
  return (
    <TeamBuilderDialog
      ledger={props.ledger}
      profiles={props.profiles}
      availableSkills={props.availableSkills}
      onSubmit={props.onSubmit}
      onClose={props.onClose}
    />
  );
}

/** The project has no organization: the invitation, then the create flow (cancel returns to the invitation). */
function OrganizationCreateArea(props: {
  readonly profiles: readonly AgentProfileView[];
  readonly onCreate: (input: CreateOrganizationInput) => Promise<void>;
}): ReactElement {
  const [creating, setCreating] = useState(false);
  if (creating) {
    return (
      <CreateOrganizationFlow profiles={props.profiles} onCreate={props.onCreate} onCancel={() => { setCreating(false); }} />
    );
  }
  return <EmptyOrganizations onCreate={() => { setCreating(true); }} />;
}

/** Organization screen: the selected project's organization, or the create area when it has none. */
export function OrganizationModeView({
  organizations: controller,
  profiles,
  availableSkills,
  onLaunchTeamDag,
  schedules,
  onScheduleTeam,
  governanceFocus,
  onGovernanceFocusConsumed,
  missionFocus,
  onMissionFocusConsumed,
}: OrganizationModeViewProps): ReactElement {
  const { t } = useTranslation();
  const [createdId, setCreatedId] = useState<string | null>(null);
  const [builderOpen, setBuilderOpen] = useState(false);
  // The deep link is read once at mount; the App copy is cleared so a later visit opens on 팀 as usual.
  const [focus] = useState(governanceFocus ?? null);
  const [activeMissionFocus, setActiveMissionFocus] = useState<OrganizationMissionFocus | null>(
    missionFocus ?? null,
  );
  const [seenMissionNonce, setSeenMissionNonce] = useState<number | null>(missionFocus?.nonce ?? null);
  const [tab, setTab] = useState<OrganizationTab>(() =>
    resolveInitialOrganizationTab(focus, activeMissionFocus),
  );
  if (missionFocus !== null && missionFocus !== undefined && missionFocus.nonce !== seenMissionNonce) {
    setSeenMissionNonce(missionFocus.nonce);
    setActiveMissionFocus(missionFocus);
    setTab('missions');
  }
  useEffect(() => {
    onGovernanceFocusConsumed?.();
  }, [onGovernanceFocusConsumed]);
  useEffect(() => {
    if (missionFocus !== null && missionFocus !== undefined) {
      onMissionFocusConsumed?.();
    }
  }, [missionFocus, onMissionFocusConsumed]);
  const [refreshTick, setRefreshTick] = useState(0);
  const { projectOrganization, ledger } = controller;
  const readOnly = ledger?.organization.state !== 'ACTIVE';
  const actions: OrganizationTeamActions = {
    addMember: controller.addMember,
    removeMember: controller.removeMember,
    retireTeam: controller.retireTeam,
    launchTeamDag: onLaunchTeamDag,
  };

  const handleCreate = async (input: CreateOrganizationInput): Promise<void> => {
    const created = await controller.createOrganization(input);
    setCreatedId(created.organizationId);
    setTab('teams');
  };

  return (
    <section aria-label={t('organization.view.aria')} className="flex-1 overflow-y-auto codex-scroll">
      <div className="w-full px-8 py-6 space-y-5">
        <OrganizationViewHeader
          loading={controller.loading}
          onRefresh={() => {
            void controller.refresh();
            setRefreshTick((tick) => tick + 1);
          }}
        />

        <OrganizationLoadNotices controller={controller} />

        {projectOrganization !== null && projectOrganization.organization === null ? (
          <OrganizationCreateArea profiles={profiles} onCreate={handleCreate} />
        ) : null}

        {projectOrganization !== null && projectOrganization.organization !== null && ledger !== null ? (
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
              governanceFocus={focus}
              missionFocus={activeMissionFocus}
              controller={controller}
              teamsTab={{
                profiles,
                availableSkills,
                actions,
                onOpenBuilder: () => { setBuilderOpen(true); },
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
        availableSkills={availableSkills}
        onSubmit={controller.createTeam}
        onClose={() => { setBuilderOpen(false); }}
      />
    </section>
  );
}
