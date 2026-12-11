import { useCallback, useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import type { TFunction } from 'i18next';
import { parseProfileId, parseProfileRevision, type WorkspaceId } from '../../shared/ids';
import type { DesktopAppInfo, HeterarchyDesktopBridge } from '../../shared/ipc';
import { GatewayClient, GatewayHttpError, GatewayOfflineError } from '../api/gatewayClient';
import {
  refreshOAuthMcpStatusSafely,
  useConsoleRuntimeSettings,
} from '../api/runtimeSettingsHelpers';
import type {
  BrokerSettingsRequest,
  BrokerSettingsResponse,
  CliSettingsResponse,
  CliToolKey,
  CreateProfileRequest,
  DaemonLogsResponse,
  McpConnectionsResponse,
  OAuthMcpStatusResponse,
  ScheduledJobItem,
  SkillPackageItem,
  SkillPackagesResponse,
} from '../api/types';
import type { CliQuotaUsage } from '../api/useCliQuotaUsage';
import { isAborted } from '../app/appContracts';
import { mapSkillMetadata } from '../app/dagRunViewMappers';
import { mapAgentProfileToView } from '../components/center/dagRunAuthority';
import {
  hasActiveScheduledOccurrence,
  startScheduledViewRefreshLoop,
} from '../components/center/scheduledNavigation';
import type { GatewayHealthTone, RailDestination } from '../components/rail/LeftIconRail';
import type { AgentProfileView, WorkspaceSkillView } from '../components/types/uiModels';

interface GatewayErrorCallbacks {
  readonly setGatewayHealth: Dispatch<SetStateAction<GatewayHealthTone>>;
  readonly setGatewayOfflineMessage: Dispatch<SetStateAction<string | null>>;
}

function isGatewayTransportUnavailable(error: unknown): error is GatewayOfflineError | GatewayHttpError {
  return (
    error instanceof GatewayOfflineError ||
    (error instanceof GatewayHttpError && error.status >= 502)
  );
}

function shouldFallbackToUnscopedSkills(
  targetWorkspaceId: WorkspaceId | null,
  error: unknown,
): boolean {
  return (
    targetWorkspaceId !== null &&
    error instanceof GatewayHttpError &&
    (error.status === 404 ||
      error.status === 401 ||
      (error.status === 409 && error.code === 'FORGE_UNAVAILABLE'))
  );
}

function useSkillsAndConsoleHub(params: {
  readonly client: GatewayClient;
  readonly centerView: RailDestination;
  readonly gatewayHealth: GatewayHealthTone;
  readonly skipInitialFetch: boolean | undefined;
  readonly initialSkills: readonly WorkspaceSkillView[] | undefined;
  readonly gatewayErrors: GatewayErrorCallbacks;
  readonly t: TFunction;
}) {
  const { client, centerView, gatewayHealth, skipInitialFetch, gatewayErrors, t } = params;
  const [skills, setSkills] = useState<readonly WorkspaceSkillView[]>(params.initialSkills ?? []);
  const [skillsTruncated, setSkillsTruncated] = useState(false);
  const [skillsLoading, setSkillsLoading] = useState(false);
  const [skillsError, setSkillsError] = useState<string | null>(null);
  const [skillPackages, setSkillPackages] = useState<readonly SkillPackageItem[]>([]);
  const [skillPackagesMeta, setSkillPackagesMeta] = useState<SkillPackagesResponse | null>(null);
  const [mcpConnections, setMcpConnections] = useState<McpConnectionsResponse | null>(null);
  const [schedules, setSchedulesState] = useState<readonly ScheduledJobItem[]>([]);
  const [schedulesStatus, setSchedulesStatus] = useState<'loading' | 'loaded' | 'error'>('loading');

  const setSchedules: Dispatch<SetStateAction<readonly ScheduledJobItem[]>> = useCallback((next) => {
    setSchedulesState(next);
    setSchedulesStatus('loaded');
  }, []);

  const refreshSchedules = useCallback(async (signal?: AbortSignal): Promise<void> => {
    try {
      const response = await client.fetchSchedules(signal);
      if (!isAborted(signal)) {
        setSchedulesState(response.schedules);
        setSchedulesStatus('loaded');
      }
    } catch {
      if (!isAborted(signal)) {
        setSchedulesStatus('error');
      }
    }
  }, [client]);

  const activeSchedulePolling = useMemo(
    () => hasActiveScheduledOccurrence(schedules),
    [schedules],
  );

  useEffect(
    () =>
      startScheduledViewRefreshLoop({
        enabled:
          gatewayHealth === 'online' &&
          skipInitialFetch !== true &&
          (centerView === 'scheduled' || centerView === 'home' || activeSchedulePolling),
        client,
        onSchedules: setSchedules,
        onError: () => {
          setSchedulesStatus('error');
        },
        intervalMs: centerView === 'scheduled' || activeSchedulePolling ? 2_500 : 30_000,
      }),
    [centerView, activeSchedulePolling, gatewayHealth, client, skipInitialFetch, setSchedules],
  );

  const refreshSkills = async (
    targetWorkspaceId: WorkspaceId | null,
    signal?: AbortSignal,
    overrideClient?: GatewayClient,
  ): Promise<void> => {
    const activeClient = overrideClient ?? client;
    setSkillsLoading(true);
    setSkillsError(null);
    try {
      let res;
      try {
        res = await activeClient.fetchWorkspaceSkills(targetWorkspaceId ?? undefined, signal);
      } catch (scopedError: unknown) {
        if (shouldFallbackToUnscopedSkills(targetWorkspaceId, scopedError)) {
          res = await activeClient.fetchWorkspaceSkills(undefined, signal);
        } else {
          throw scopedError;
        }
      }
      if (isAborted(signal)) return;
      setSkills(res.skills.map(mapSkillMetadata));
      setSkillsTruncated(res.truncated);
    } catch (error: unknown) {
      if (isAborted(signal)) return;
      if (isGatewayTransportUnavailable(error)) {
        gatewayErrors.setGatewayHealth('offline');
        gatewayErrors.setGatewayOfflineMessage(error.message);
      } else {
        setSkillsError(error instanceof Error ? error.message : t('errors.loadSkills'));
      }
    } finally {
      if (!isAborted(signal)) setSkillsLoading(false);
    }
  };

  const refreshConsoleHub = async (
    signal?: AbortSignal,
    overrideClient?: GatewayClient,
  ): Promise<void> => {
    const activeClient = overrideClient ?? client;
    const [mcpRes, pkgRes, schedRes] = await Promise.allSettled([
      activeClient.fetchMcpConnections(signal),
      activeClient.fetchSkillPackages(signal),
      activeClient.fetchSchedules(signal),
    ]);
    if (isAborted(signal)) return;
    if (mcpRes.status === 'fulfilled') setMcpConnections(mcpRes.value);
    if (pkgRes.status === 'fulfilled') {
      setSkillPackages(pkgRes.value.packages);
      setSkillPackagesMeta(pkgRes.value);
    }
    if (schedRes.status === 'fulfilled') setSchedules(schedRes.value.schedules);
    else setSchedulesStatus('error');
  };

  return {
    skills,
    skillsTruncated,
    skillsLoading,
    skillsError,
    skillPackages,
    setSkillPackages,
    skillPackagesMeta,
    setSkillPackagesMeta,
    mcpConnections,
    setMcpConnections,
    schedules,
    schedulesStatus,
    setSchedules,
    refreshSchedules,
    refreshSkills,
    refreshConsoleHub,
  };
}

function useProfilesController(params: {
  readonly client: GatewayClient;
  readonly gatewayErrors: GatewayErrorCallbacks;
  readonly t: TFunction;
}) {
  const { client, gatewayErrors, t } = params;
  const [profiles, setProfiles] = useState<readonly AgentProfileView[]>([]);
  const profilesRef = useRef<readonly AgentProfileView[]>([]);
  useEffect(() => {
    profilesRef.current = profiles;
  }, [profiles]);
  const [profilesLoading, setProfilesLoading] = useState(false);
  const [profilesError, setProfilesError] = useState<string | null>(null);
  const [selectedProfileId, setSelectedProfileId] = useState<string | null>(null);

  const refreshProfiles = async (
    signal?: AbortSignal,
    overrideClient?: GatewayClient,
  ): Promise<readonly AgentProfileView[]> => {
    const activeClient = overrideClient ?? client;
    setProfilesLoading(true);
    setProfilesError(null);
    try {
      const rawProfiles = await activeClient.listProfiles(64, signal);
      if (isAborted(signal)) return [];
      const mapped = rawProfiles
        .filter((p) => p.lifecycleState.toLowerCase() !== 'retired')
        .map(mapAgentProfileToView);
      profilesRef.current = mapped;
      setProfiles(mapped);
      setSelectedProfileId((prev) => prev ?? mapped.at(0)?.profileId ?? null);
      return mapped;
    } catch (error: unknown) {
      if (isAborted(signal)) return [];
      if (isGatewayTransportUnavailable(error)) {
        gatewayErrors.setGatewayHealth('offline');
        gatewayErrors.setGatewayOfflineMessage(error.message);
      } else {
        setProfilesError(error instanceof Error ? error.message : t('errors.loadProfiles'));
      }
      return [];
    } finally {
      if (!isAborted(signal)) setProfilesLoading(false);
    }
  };

  const handleCreateProfile = async (req: CreateProfileRequest): Promise<void> => {
    await client.createProfile(req);
    await refreshProfiles();
  };

  const handleRetireProfile = async (profileId: string, revision: number): Promise<void> => {
    await client.retireProfile(parseProfileId(profileId), parseProfileRevision(revision));
    setProfiles((prev) => prev.filter((p) => p.profileId !== profileId));
    setSelectedProfileId((prev) => (prev === profileId ? null : prev));
    await refreshProfiles();
  };

  const handleRetireProfiles = async (
    targets: readonly { readonly profileId: string; readonly revision: number }[],
  ): Promise<void> => {
    if (targets.length === 0) return;
    const retiredIds = new Set<string>();
    try {
      for (const target of targets) {
        await client.retireProfile(
          parseProfileId(target.profileId),
          parseProfileRevision(target.revision),
        );
        retiredIds.add(target.profileId);
      }
    } finally {
      if (retiredIds.size > 0) {
        setProfiles((prev) => prev.filter((p) => !retiredIds.has(p.profileId)));
        setSelectedProfileId((prev) => (prev !== null && retiredIds.has(prev) ? null : prev));
        await refreshProfiles();
      }
    }
  };

  return {
    profiles,
    profilesRef,
    profilesLoading,
    profilesError,
    selectedProfileId,
    setSelectedProfileId,
    refreshProfiles,
    handleCreateProfile,
    handleRetireProfile,
    handleRetireProfiles,
  };
}

function useBrokerAndOAuthController(params: {
  readonly client: GatewayClient;
  readonly t: TFunction;
}) {
  const { client, t } = params;
  const [broker, setBroker] = useState<BrokerSettingsResponse | null>(null);
  const [brokerBusy, setBrokerBusy] = useState(false);
  const [brokerError, setBrokerError] = useState<string | null>(null);
  const [oauthMcpStatus, setOauthMcpStatus] = useState<OAuthMcpStatusResponse | null>(null);
  const [oauthMcpError, setOauthMcpError] = useState<string | null>(null);

  const refreshBrokerAndOAuth = async (signal?: AbortSignal): Promise<void> => {
    const [brokerRes, oauthRes] = await Promise.allSettled([
      client.getBrokerSettings(signal),
      client.getOAuthMcpStatus(signal),
    ]);
    if (isAborted(signal)) return;
    if (brokerRes.status === 'fulfilled') {
      setBroker(brokerRes.value);
      setBrokerError(null);
    } else {
      setBrokerError(
        brokerRes.reason instanceof Error ? brokerRes.reason.message : t('errors.loadBroker'),
      );
    }
    if (oauthRes.status === 'fulfilled') {
      setOauthMcpStatus(oauthRes.value);
      setOauthMcpError(null);
    } else {
      setOauthMcpError(
        oauthRes.reason instanceof Error ? oauthRes.reason.message : t('errors.loadOAuthMcp'),
      );
    }
  };

  const runBrokerAction = async (action: () => Promise<BrokerSettingsResponse>): Promise<void> => {
    setBrokerBusy(true);
    setBrokerError(null);
    try {
      setBroker(await action());
    } catch (error: unknown) {
      setBrokerError(error instanceof Error ? error.message : t('errors.brokerRequest'));
    } finally {
      setBrokerBusy(false);
    }
  };

  const handleProbeBroker = (): Promise<void> => runBrokerAction(() => client.probeBroker());

  const handleRecoverBrokerOwner = async (): Promise<void> => {
    setBrokerBusy(true);
    setBrokerError(null);
    try {
      setBroker(await client.recoverBrokerOwner());
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : t('errors.brokerRecovery');
      setBrokerError(message);
      throw error instanceof Error ? error : new Error(message);
    } finally {
      setBrokerBusy(false);
    }
  };

  const handleSaveBroker = (req: BrokerSettingsRequest): Promise<void> =>
    runBrokerAction(() => client.saveBrokerSettings(req));

  const refreshOAuthMcpStatus = (overrideClient?: GatewayClient): Promise<void> =>
    refreshOAuthMcpStatusSafely(
      (sig) => (overrideClient ?? client).getOAuthMcpStatus(sig),
      setOauthMcpStatus,
      setOauthMcpError,
    );

  return {
    broker,
    brokerBusy,
    brokerError,
    oauthMcpStatus,
    oauthMcpError,
    refreshBrokerAndOAuth,
    handleProbeBroker,
    handleRecoverBrokerOwner,
    handleSaveBroker,
    refreshOAuthMcpStatus,
  };
}

function useCliRuntimeAndLogsController(params: {
  readonly client: GatewayClient;
  readonly setClient: Dispatch<SetStateAction<GatewayClient>>;
  readonly injectedClient: GatewayClient | undefined;
  readonly skipInitialFetch: boolean | undefined;
  readonly desktopBridge: HeterarchyDesktopBridge | undefined;
  readonly appInfo: DesktopAppInfo | null;
  readonly setAppInfo: Dispatch<SetStateAction<DesktopAppInfo | null>>;
  readonly quotaUsage: CliQuotaUsage;
  readonly refreshOAuthMcpStatus: (overrideClient?: GatewayClient) => Promise<void>;
  readonly t: TFunction;
}) {
  const { client, quotaUsage, refreshOAuthMcpStatus, t } = params;
  const [daemonLogs, setDaemonLogs] = useState<DaemonLogsResponse | null>(null);
  const [daemonLogsLoading, setDaemonLogsLoading] = useState(false);
  const [daemonLogsError, setDaemonLogsError] = useState<string | null>(null);
  const [cliSettings, setCliSettings] = useState<CliSettingsResponse | null>(null);
  const [cliBusy, setCliBusy] = useState(false);
  const [cliError, setCliError] = useState<string | null>(null);

  const refreshCliSettings = async (
    signal?: AbortSignal,
    overrideClient?: GatewayClient,
  ): Promise<void> => {
    const activeClient = overrideClient ?? client;
    setCliBusy(true);
    setCliError(null);
    try {
      const response = await activeClient.getCliSettings(signal);
      if (!isAborted(signal)) setCliSettings(response);
    } catch (error: unknown) {
      if (!isAborted(signal)) {
        setCliError(error instanceof Error ? error.message : t('errors.detectCli'));
      }
    } finally {
      if (!isAborted(signal)) setCliBusy(false);
    }
  };

  const handleSaveCliPath = async (tool: CliToolKey, path: string | null): Promise<void> => {
    setCliBusy(true);
    setCliError(null);
    try {
      setCliSettings(await client.saveCliPath(tool, path));
      quotaUsage.refresh(true);
    } catch (error: unknown) {
      setCliError(error instanceof Error ? error.message : t('errors.saveCliPath'));
    } finally {
      setCliBusy(false);
    }
  };

  const handleToggleCliEnabled = async (tool: CliToolKey, enabled: boolean): Promise<void> => {
    setCliBusy(true);
    setCliError(null);
    try {
      setCliSettings(await client.updateCliEnabled(tool, enabled));
      quotaUsage.refresh(true);
    } catch (error: unknown) {
      setCliError(error instanceof Error ? error.message : t('errors.updateCliEnabled'));
    } finally {
      setCliBusy(false);
    }
  };

  const runtimeSettingsState = useConsoleRuntimeSettings({
    client,
    injectedClient: params.injectedClient,
    skipInitialFetch: params.skipInitialFetch,
    desktopBridge: params.desktopBridge,
    appInfo: params.appInfo,
    setAppInfo: params.setAppInfo,
    createGatewayClient: (opts) => new GatewayClient(opts),
    setClient: params.setClient,
    onAfterSave: async (activeClient) => {
      await Promise.allSettled([
        refreshOAuthMcpStatus(activeClient),
        refreshCliSettings(undefined, activeClient),
      ]);
    },
  });

  const refreshDaemonLogs = async (
    signal?: AbortSignal,
    overrideClient?: GatewayClient,
  ): Promise<void> => {
    const activeClient = overrideClient ?? client;
    setDaemonLogsLoading(true);
    setDaemonLogsError(null);
    try {
      const response = await activeClient.fetchDaemonLogs(120, signal);
      if (!isAborted(signal)) setDaemonLogs(response);
    } catch (error: unknown) {
      if (!isAborted(signal)) {
        setDaemonLogsError(error instanceof Error ? error.message : t('errors.loadDaemonLogs'));
      }
    } finally {
      if (!isAborted(signal)) setDaemonLogsLoading(false);
    }
  };

  return {
    daemonLogs,
    daemonLogsLoading,
    daemonLogsError,
    refreshDaemonLogs,
    cliSettings,
    cliBusy,
    cliError,
    runtimeSettingsState,
    refreshCliSettings,
    handleSaveCliPath,
    handleToggleCliEnabled,
  };
}

export function useConsoleSettingsController(params: {
  readonly client: GatewayClient;
  readonly setClient: Dispatch<SetStateAction<GatewayClient>>;
  readonly injectedClient: GatewayClient | undefined;
  readonly skipInitialFetch: boolean | undefined;
  readonly desktopBridge: HeterarchyDesktopBridge | undefined;
  readonly appInfo: DesktopAppInfo | null;
  readonly setAppInfo: Dispatch<SetStateAction<DesktopAppInfo | null>>;
  readonly quotaUsage: CliQuotaUsage;
  readonly centerView: RailDestination;
  readonly gatewayHealth: GatewayHealthTone;
  readonly setGatewayHealth: Dispatch<SetStateAction<GatewayHealthTone>>;
  readonly setGatewayOfflineMessage: Dispatch<SetStateAction<string | null>>;
  readonly initialSkills: readonly WorkspaceSkillView[] | undefined;
  readonly t: TFunction;
}) {
  const gatewayErrors: GatewayErrorCallbacks = {
    setGatewayHealth: params.setGatewayHealth,
    setGatewayOfflineMessage: params.setGatewayOfflineMessage,
  };
  const hub = useSkillsAndConsoleHub({
    client: params.client,
    centerView: params.centerView,
    gatewayHealth: params.gatewayHealth,
    skipInitialFetch: params.skipInitialFetch,
    initialSkills: params.initialSkills,
    gatewayErrors,
    t: params.t,
  });
  const profilesCtrl = useProfilesController({
    client: params.client,
    gatewayErrors,
    t: params.t,
  });
  const brokerOAuth = useBrokerAndOAuthController({
    client: params.client,
    t: params.t,
  });
  const cliRuntimeLogs = useCliRuntimeAndLogsController({
    client: params.client,
    setClient: params.setClient,
    injectedClient: params.injectedClient,
    skipInitialFetch: params.skipInitialFetch,
    desktopBridge: params.desktopBridge,
    appInfo: params.appInfo,
    setAppInfo: params.setAppInfo,
    quotaUsage: params.quotaUsage,
    refreshOAuthMcpStatus: brokerOAuth.refreshOAuthMcpStatus,
    t: params.t,
  });

  return { ...hub, ...profilesCtrl, ...brokerOAuth, ...cliRuntimeLogs };
}
