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
  OAuthMcpStatusResponse,
  ScheduledJobItem,
  SkillPackageItem,
  SkillPackagesResponse,
  UpdateProfileConfigRequest,
} from '../api/types';
import type { CliQuotaUsage } from '../api/useCliQuotaUsage';
import { isAborted } from '../app/appContracts';
import { useSkipInitialFetch } from '../config/bootstrapPolicy';
import { mapSkillMetadata } from '../app/dagRunViewMappers';
import { mapAgentProfileToView } from '../components/center/dagRunAuthority';
import {
  hasActiveScheduledOccurrence,
  startScheduledViewRefreshLoop,
} from '../components/center/scheduledNavigation';
import type { GatewayHealthTone, RailDestination } from '../components/rail/LeftIconRail';
import type { AgentProfileView, WorkspaceSkillView } from '../components/types/uiModels';
import { describeError } from '../api/gatewayErrors';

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
      (error.status === 409 && error.code === 'FORGE_UNAVAILABLE'))
  );
}

function useSkillsAndConsoleHub(params: {
  readonly client: GatewayClient;
  readonly centerView: RailDestination;
  readonly gatewayHealth: GatewayHealthTone;
  readonly gatewayErrors: GatewayErrorCallbacks;
  readonly t: TFunction;
}) {
  const skipInitialFetch = useSkipInitialFetch();
  const { client, centerView, gatewayHealth, gatewayErrors, t } = params;
  const [skills, setSkills] = useState<readonly WorkspaceSkillView[]>([]);
  const [skillsTruncated, setSkillsTruncated] = useState(false);
  const [skillsLoading, setSkillsLoading] = useState(false);
  const [skillsError, setSkillsError] = useState<string | null>(null);
  const [skillPackages, setSkillPackages] = useState<readonly SkillPackageItem[]>([]);
  const [skillPackagesMeta, setSkillPackagesMeta] = useState<SkillPackagesResponse | null>(null);
  const [schedules, setSchedulesState] = useState<readonly ScheduledJobItem[]>([]);
  const [schedulesStatus, setSchedulesStatus] = useState<'loading' | 'loaded' | 'error'>('loading');

  // Reads are numbered as they start; one older than what is shown is dropped. Comparing with the shown
  // read, not the latest started, keeps a gateway slower than the poll interval from blanking the list.
  const startedReadRef = useRef(0);
  const shownReadRef = useRef(0);

  /** Shows the list a mutation answered with; every read started before it is now stale. */
  const setSchedules = useCallback((next: readonly ScheduledJobItem[]): void => {
    shownReadRef.current = ++startedReadRef.current;
    setSchedulesState(next);
    setSchedulesStatus('loaded');
  }, []);

  const loadSchedules = useCallback(
    async (signal?: AbortSignal, overrideClient?: GatewayClient): Promise<void> => {
      const readId = ++startedReadRef.current;
      const isStale = (): boolean => isAborted(signal) || readId < shownReadRef.current;
      try {
        const response = await (overrideClient ?? client).fetchSchedules(signal);
        if (isStale()) return;
        shownReadRef.current = readId;
        setSchedulesState(response.schedules);
        setSchedulesStatus('loaded');
      } catch (error: unknown) {
        if (!isStale()) setSchedulesStatus('error');
        throw error;
      }
    },
    [client],
  );

  const refreshSchedules = useCallback(
    (signal?: AbortSignal, overrideClient?: GatewayClient): Promise<void> =>
      loadSchedules(signal, overrideClient).catch(() => undefined),
    [loadSchedules],
  );

  const activeSchedulePolling = useMemo(
    () => hasActiveScheduledOccurrence(schedules),
    [schedules],
  );

  useEffect(
    () =>
      startScheduledViewRefreshLoop({
        enabled:
          gatewayHealth === 'online' &&
          !skipInitialFetch &&
          (centerView === 'scheduled' || centerView === 'home' || activeSchedulePolling),
        refresh: refreshSchedules,
        intervalMs: centerView === 'scheduled' || activeSchedulePolling ? 2_500 : 30_000,
      }),
    [centerView, activeSchedulePolling, gatewayHealth, skipInitialFetch, refreshSchedules],
  );

  const latestSkillsReadRef = useRef(0);
  const refreshSkills = async (
    targetWorkspaceId: WorkspaceId | null,
    signal?: AbortSignal,
    overrideClient?: GatewayClient,
  ): Promise<void> => {
    const activeClient = overrideClient ?? client;
    const readId = ++latestSkillsReadRef.current;
    // A slow read for the previous workspace must not replace the current one's skills.
    const isStale = (): boolean => isAborted(signal) || readId !== latestSkillsReadRef.current;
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
      if (isStale()) return;
      setSkills(res.skills.map(mapSkillMetadata));
      setSkillsTruncated(res.truncated);
    } catch (error: unknown) {
      if (isStale()) return;
      if (isGatewayTransportUnavailable(error)) {
        gatewayErrors.setGatewayHealth('offline');
        gatewayErrors.setGatewayOfflineMessage(error.message);
      } else {
        setSkillsError(describeError(error, t('errors.loadSkills')));
      }
    } finally {
      if (!isStale()) setSkillsLoading(false);
    }
  };

  const refreshConsoleHub = async (
    signal?: AbortSignal,
    overrideClient?: GatewayClient,
  ): Promise<void> => {
    const activeClient = overrideClient ?? client;
    const [pkgRes] = await Promise.allSettled([
      activeClient.fetchSkillPackages(signal),
      refreshSchedules(signal, overrideClient),
    ]);
    if (isAborted(signal)) return;
    if (pkgRes.status === 'fulfilled') {
      setSkillPackages(pkgRes.value.packages);
      setSkillPackagesMeta(pkgRes.value);
    }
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
    schedules,
    schedulesStatus,
    setSchedules,
    loadSchedules,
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

  const latestReadRef = useRef(0);
  const refreshProfiles = async (
    signal?: AbortSignal,
    overrideClient?: GatewayClient,
  ): Promise<readonly AgentProfileView[]> => {
    const activeClient = overrideClient ?? client;
    const readId = ++latestReadRef.current;
    const isLatest = (): boolean => readId === latestReadRef.current;
    setProfilesLoading(true);
    setProfilesError(null);
    try {
      const rawProfiles = await activeClient.listProfiles(64, signal);
      if (isAborted(signal)) return [];
      const mapped = rawProfiles
        .filter((p) => p.lifecycleState.toLowerCase() !== 'retired')
        .map(mapAgentProfileToView);
      if (!isLatest()) return mapped;
      profilesRef.current = mapped;
      setProfiles(mapped);
      setSelectedProfileId((prev) => prev ?? mapped.at(0)?.profileId ?? null);
      return mapped;
    } catch (error: unknown) {
      if (isAborted(signal) || !isLatest()) return [];
      if (isGatewayTransportUnavailable(error)) {
        gatewayErrors.setGatewayHealth('offline');
        gatewayErrors.setGatewayOfflineMessage(error.message);
      } else {
        setProfilesError(describeError(error, t('errors.loadProfiles')));
      }
      return [];
    } finally {
      if (!isAborted(signal) && isLatest()) setProfilesLoading(false);
    }
  };

  const handleCreateProfile = async (req: CreateProfileRequest): Promise<void> => {
    await client.createProfile(req);
    await refreshProfiles();
  };

  const handleUpdateProfile = async (
    profileId: string,
    req: UpdateProfileConfigRequest,
  ): Promise<void> => {
    await client.updateAgentProfile(parseProfileId(profileId), req);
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
    handleUpdateProfile,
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
      setBrokerError(describeError(error, t('errors.brokerRequest')));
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
      const message = describeError(error, t('errors.brokerRecovery'));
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
        setCliError(describeError(error, t('errors.detectCli')));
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
      setCliError(describeError(error, t('errors.saveCliPath')));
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
      setCliError(describeError(error, t('errors.updateCliEnabled')));
    } finally {
      setCliBusy(false);
    }
  };

  const runtimeSettingsState = useConsoleRuntimeSettings({
    client,
    injectedClient: params.injectedClient,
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
        setDaemonLogsError(describeError(error, t('errors.loadDaemonLogs')));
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
  readonly desktopBridge: HeterarchyDesktopBridge | undefined;
  readonly appInfo: DesktopAppInfo | null;
  readonly setAppInfo: Dispatch<SetStateAction<DesktopAppInfo | null>>;
  readonly quotaUsage: CliQuotaUsage;
  readonly centerView: RailDestination;
  readonly gatewayHealth: GatewayHealthTone;
  readonly setGatewayHealth: Dispatch<SetStateAction<GatewayHealthTone>>;
  readonly setGatewayOfflineMessage: Dispatch<SetStateAction<string | null>>;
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
    desktopBridge: params.desktopBridge,
    appInfo: params.appInfo,
    setAppInfo: params.setAppInfo,
    quotaUsage: params.quotaUsage,
    refreshOAuthMcpStatus: brokerOAuth.refreshOAuthMcpStatus,
    t: params.t,
  });

  return { ...hub, ...profilesCtrl, ...brokerOAuth, ...cliRuntimeLogs };
}
