import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { DEFAULT_GATEWAY_URL } from '../../../shared/ipc';
import type {
  BrokerSettingsRequest,
  BrokerSettingsResponse,
  CliSettingsResponse,
  CliToolKey,
  ConsoleProjectItem,
  DaemonLogsResponse,
  DiscussionPersonaItem,
  ModeratorSystemPromptItem,
  OAuthMcpStatusResponse,
  RuntimeSettingsView,
  SkillPackageItem,
  UpdateConsoleRuntimeSettingsRequest,
  UpsertDiscussionPersonaRequest,
  UpsertModeratorSystemPromptRequest,
} from '../../api/types';
import type { CliQuotaUsage } from '../../api/useCliQuotaUsage';
import { TW_CARD, TW_FOCUS_RING } from '../../styles/twTokens';
import { CliConnectionCard } from '../center/CliConnectionCard';
import { FontScaleSettingsCard } from '../center/FontScaleSettingsCard';
import { LanguageSettingsCard } from '../center/LanguageSettingsCard';
import { ModeratorSystemPromptManager } from '../center/ModeratorSystemPromptManager';
import { ModuleRestartSettings } from '../center/ModuleRestartSettings';
import { PersonaManagementWorkbench } from '../center/PersonaManagementWorkbench';
import { RuntimeEnvironmentSettingsCard } from '../center/RuntimeEnvironmentSettingsCard';
import { CliUsagePanel } from '../common/CliUsagePanel';
import { ChevronDownIcon } from '../icons/MonolineIcons';
import type { GatewayHealthTone } from '../rail/LeftIconRail';
import {
  SystemHealthDoctorPanel,
  type SystemHealthClient,
} from '../system-health/SystemHealthDoctorPanel';
import type { AgentProfileView, WorkspaceSkillView } from '../types/uiModels';
import { BrokerSettingsCard } from './BrokerSettingsCard';
import { BrokerLogCard } from './BrokerStatusPanels';
import { DaemonLogsSection } from './DaemonLogsSection';
import { DesktopNotificationSettingsCard } from './DesktopNotificationSettingsCard';
import type { McpCatalogClient } from './mcpCatalogDataOps';
import { OAuthMcpStatusCard } from './OAuthMcpStatusCard';
import { TurnLimitsSettingsCard, type TurnLimitsClient } from './TurnLimitsSettingsCard';

export type SettingsSectionId =
  | 'appearance'
  | 'notifications'
  | 'cli'
  | 'mcp'
  | 'personas'
  | 'runtime'
  | 'connection'
  | 'system'
  | 'logs';

export interface SettingsViewProps {
  readonly quotaUsage?: CliQuotaUsage | undefined;
  readonly gatewayHealth: GatewayHealthTone;
  readonly gatewayUrl?: string | undefined;
  readonly daemonLogs: DaemonLogsResponse | null;
  readonly isLoadingLogs: boolean;
  readonly logsError: string | null;
  readonly onRefreshLogs: () => void;
  readonly onRetryGateway: () => void;
  readonly broker?: BrokerSettingsResponse | null | undefined;
  readonly brokerBusy?: boolean | undefined;
  readonly brokerError?: string | null | undefined;
  readonly onProbeBroker?: (() => void | Promise<void>) | undefined;
  readonly onRecoverBrokerOwner?: (() => void | Promise<void>) | undefined;
  readonly onSaveBroker?: ((request: BrokerSettingsRequest) => void | Promise<void>) | undefined;
  readonly oauthMcpStatus?: OAuthMcpStatusResponse | null | undefined;
  readonly oauthMcpError?: string | null | undefined;
  readonly onRefreshOAuthMcpStatus?: (() => void | Promise<void>) | undefined;
  readonly runtimeSettings?: RuntimeSettingsView | null | undefined;
  readonly runtimeSettingsBusy?: boolean | undefined;
  readonly runtimeSettingsError?: string | null | undefined;
  readonly onRefreshRuntimeSettings?: (() => void | Promise<void>) | undefined;
  readonly onSaveRuntimeSettings?:
    | ((request: UpdateConsoleRuntimeSettingsRequest) => void | Promise<void>)
    | undefined;
  readonly onPickDirectory?: (() => Promise<string | null>) | undefined;
  readonly cliSettings?: CliSettingsResponse | null | undefined;
  readonly cliBusy?: boolean | undefined;
  readonly cliError?: string | null | undefined;
  readonly onRefreshCli?: (() => void | Promise<void>) | undefined;
  readonly onSaveCliPath?:
    | ((tool: CliToolKey, path: string | null) => void | Promise<void>)
    | undefined;
  readonly onToggleCliEnabled?:
    | ((tool: CliToolKey, enabled: boolean) => void | Promise<void>)
    | undefined;
  readonly initialSection?: SettingsSectionId | undefined;
  readonly sectionNonce?: number | undefined;
  readonly profiles?: readonly AgentProfileView[] | undefined;
  readonly discussionPersonas?: readonly DiscussionPersonaItem[] | undefined;
  readonly availableSkills?: readonly WorkspaceSkillView[] | undefined;
  readonly skillPackages?: readonly SkillPackageItem[] | undefined;
  readonly onUpsertDiscussionPersona?:
    | ((request: UpsertDiscussionPersonaRequest) => Promise<void>)
    | undefined;
  readonly onDeleteDiscussionPersona?: ((personaId: string) => Promise<void>) | undefined;
  readonly onRefreshDiscussionPersonas?: (() => void) | undefined;
  readonly moderatorSystemPrompts?: readonly ModeratorSystemPromptItem[] | undefined;
  readonly onUpsertModeratorSystemPrompt?:
    | ((request: UpsertModeratorSystemPromptRequest) => Promise<void>)
    | undefined;
  readonly onDeleteModeratorSystemPrompt?: ((promptId: string) => Promise<void>) | undefined;
  readonly onRefreshModeratorSystemPrompts?: (() => void) | undefined;
  readonly client?: (SystemHealthClient & McpCatalogClient & TurnLimitsClient) | undefined;
  readonly projects?: readonly ConsoleProjectItem[] | undefined;
  readonly activeWorkspaceId?: string | null | undefined;
  readonly activeProjectName?: string | null | undefined;
  readonly onOpenProjectSettings?: (() => void) | undefined;
}

const SETTINGS_NAV_GROUPS = [
  {
    groupKey: 'settings.groupApp',
    items: [
      { id: 'appearance', labelKey: 'settings.sectionAppearance' },
      { id: 'notifications', labelKey: 'settings.sectionNotifications' },
    ],
  },
  {
    groupKey: 'settings.groupAiTools',
    items: [
      { id: 'cli', labelKey: 'settings.sectionCli' },
      { id: 'mcp', labelKey: 'settings.sectionMcp' },
      { id: 'personas', labelKey: 'settings.sectionPersonas' },
    ],
  },
  {
    groupKey: 'settings.groupRuntimeSystem',
    items: [
      { id: 'runtime', labelKey: 'settings.sectionRuntime' },
      { id: 'connection', labelKey: 'settings.sectionConnection' },
      { id: 'system', labelKey: 'settings.sectionSystem' },
      { id: 'logs', labelKey: 'settings.sectionLogs' },
    ],
  },
] as const satisfies readonly {
  readonly groupKey: string;
  readonly items: readonly { readonly id: SettingsSectionId; readonly labelKey: string }[];
}[];

export function SettingsSidebarNav({
  section,
  onSelect,
}: {
  readonly section: SettingsSectionId;
  readonly onSelect: (next: SettingsSectionId) => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <aside className="w-full shrink-0 md:w-56">
      <div
        role="tablist"
        aria-label={t('settings.sectionsAria')}
        className="flex flex-col gap-3 rounded-2xl border border-[var(--card-border)] bg-[var(--sidebar)] p-2.5 md:sticky md:top-0"
      >
        {SETTINGS_NAV_GROUPS.map((group) => (
          <div key={group.groupKey} className="space-y-1">
            <div className="px-2.5 py-1 text-[11px] font-semibold text-[var(--muted-foreground)]">
              {t(group.groupKey)}
            </div>
            <div className="flex flex-wrap gap-1 md:flex-col">
              {group.items.map((item) => {
                const active = section === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    data-testid={`settings-section-${item.id}`}
                    onClick={() => {
                      onSelect(item.id);
                    }}
                    className={`cursor-pointer rounded-xl px-3 py-1.5 text-left text-xs transition-colors duration-150 md:w-full ${TW_FOCUS_RING} ${
                      active
                        ? 'bg-[var(--card)] font-semibold text-[var(--foreground)] shadow-xs'
                        : 'text-[var(--muted-foreground)] hover:bg-[var(--secondary)]/70 hover:text-[var(--foreground)]'
                    }`}
                  >
                    {t(item.labelKey)}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </aside>
  );
}

function PersonasSettingsSection(props: SettingsViewProps): ReactElement {
  const { t } = useTranslation();
  return (
    <div className="space-y-6">
      <PersonaManagementWorkbench
        personas={props.discussionPersonas}
        profiles={props.profiles ?? []}
        availableSkills={props.availableSkills}
        skillPackages={props.skillPackages}
        moderatorPrompts={props.moderatorSystemPrompts}
        onUpsert={props.onUpsertDiscussionPersona}
        onDelete={props.onDeleteDiscussionPersona}
        onRefresh={props.onRefreshDiscussionPersonas}
      />
      <details
        data-testid="advanced-moderator-prompts-disclosure"
        className="group overflow-hidden rounded-2xl border border-[var(--card-border)] bg-[var(--card)]"
      >
        <summary
          data-testid="advanced-moderator-prompts-summary"
          className="flex cursor-pointer list-none items-center justify-between gap-2 bg-[var(--sidebar)]/65 px-5 py-3 text-xs font-medium text-[var(--muted-foreground)] transition-colors duration-150 hover:text-[var(--foreground)] [&::-webkit-details-marker]:hidden"
        >
          <span>{t('admin.settings.advancedModerator')}</span>
          <ChevronDownIcon className="size-3.5 shrink-0 transition-transform duration-150 group-open:rotate-180" />
        </summary>
        <div className="border-t border-[var(--card-border)] p-4">
          <ModeratorSystemPromptManager
            prompts={props.moderatorSystemPrompts}
            onUpsert={props.onUpsertModeratorSystemPrompt}
            onDelete={props.onDeleteModeratorSystemPrompt}
            onRefresh={props.onRefreshModeratorSystemPrompts}
          />
        </div>
      </details>
    </div>
  );
}

function CliSettingsSection(props: SettingsViewProps): ReactElement {
  return (
    <div className="space-y-4">
      {props.quotaUsage !== undefined ? (
        <div className={`${TW_CARD} p-4`}>
          <CliUsagePanel
            data={props.quotaUsage.data}
            busy={props.quotaUsage.busy}
            error={props.quotaUsage.error}
            onRefresh={() => {
              props.quotaUsage?.refresh(true);
            }}
            detailed
          />
        </div>
      ) : null}
      <CliConnectionCard
        settings={props.cliSettings}
        busy={props.cliBusy ?? false}
        error={props.cliError}
        onRefresh={props.onRefreshCli}
        onSavePath={props.onSaveCliPath}
        onToggleEnabled={props.onToggleCliEnabled}
      />
    </div>
  );
}

export function SettingsSectionPanel({
  section,
  props,
}: {
  readonly section: SettingsSectionId;
  readonly props: SettingsViewProps;
}): ReactElement | null {
  switch (section) {
    case 'appearance':
      return (
        <div className="space-y-4">
          <LanguageSettingsCard />
          <FontScaleSettingsCard />
        </div>
      );
    case 'notifications':
      return <DesktopNotificationSettingsCard />;
    case 'cli':
      return <CliSettingsSection {...props} />;
    case 'mcp':
      return null;
    case 'personas':
      return <PersonasSettingsSection {...props} />;
    case 'runtime':
      return (
        <div className="space-y-5">
          <RuntimeEnvironmentSettingsCard
            settings={props.runtimeSettings}
            busy={props.runtimeSettingsBusy}
            error={props.runtimeSettingsError}
            onRefresh={props.onRefreshRuntimeSettings}
            onSave={props.onSaveRuntimeSettings}
            onPickDirectory={props.onPickDirectory}
          />
          <TurnLimitsSettingsCard client={props.client} />
          <OAuthMcpStatusCard
            status={props.oauthMcpStatus}
            error={props.oauthMcpError}
            onRefresh={props.onRefreshOAuthMcpStatus}
          />
        </div>
      );
    case 'connection':
      return (
        <div className="space-y-5">
          <BrokerSettingsCard
            broker={props.broker}
            busy={props.brokerBusy ?? false}
            error={props.brokerError}
            onProbe={props.onProbeBroker}
            onRecoverOwner={props.onRecoverBrokerOwner}
            onSave={props.onSaveBroker}
          />
          <BrokerLogCard broker={props.broker} daemonLogs={props.daemonLogs} />
        </div>
      );
    case 'system':
      return (
        <div className="space-y-5">
          <SystemHealthDoctorPanel
            client={props.client}
            gatewayHealth={props.gatewayHealth}
            projectId={null}
          />
          <ModuleRestartSettings />
        </div>
      );
    case 'logs':
      return (
        <DaemonLogsSection
          gatewayHealth={props.gatewayHealth}
          gatewayUrl={props.gatewayUrl ?? DEFAULT_GATEWAY_URL}
          daemonLogs={props.daemonLogs}
          isLoadingLogs={props.isLoadingLogs}
          logsError={props.logsError}
        />
      );
  }
}
