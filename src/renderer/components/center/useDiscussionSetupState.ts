import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type {
  CliSettingsResponse,
  CliToolKey,
  DiscussionContextPreset,
  DiscussionExtraDebaterRole,
  DiscussionPersonaItem,
  DiscussionRound1Mode,
  ModeratorSystemPromptItem,
  SkillPackageItem,
} from '../../api/types';
import type { CliQuotaUsage } from '../../api/useCliQuotaUsage';
import {
  buildModelAvailabilityMap,
  buildQuotaGroupSummaries,
  collectDisabledCliProviders,
  type ModelAvailability,
} from '../../config/modelAvailability';
import type { BenchmarkModelSpec, ModelCatalogSnapshot } from '../../config/modelCatalog';
import { currentLocale, i18n } from '../../i18n';
import {
  defaultDiscussionPersonaAssignmentsStore,
  useDiscussionPersonaAssignments,
} from '../../stores/discussionPersonaAssignmentsStore';
import { useImageAttachments } from '../common/imageAttachments';
import type { AgentProfileView, WorkspaceSkillView } from '../types/uiModels';
import { usePastedTextAttachments } from './composerDocumentAttachments';
import {
  createDefaultDiscussionAssistants,
  resolveAssistantsOrDefault,
  updateSeatAssistantCount,
  updateSeatAssistantEffect,
  updateSeatAssistantModel,
  updateSeatAssistantSkills,
  type DiscussionAssistantCount,
  type DiscussionAssistantsMap,
  type DiscussionDebaterRole,
} from './discussionAssistantConfig';
import { resolveExactPackApplication } from './discussionPackApply';
import {
  resolveDiscussionContextPreset,
  useModeratorSystemPromptsCatalog,
} from './discussionRoomMultipartyHelpers';
import type { DiscussionSessionSnapshot } from './discussionSessionTypes';
import { detectSkillTrigger } from './discussionRoomStateHelpers';
import { DEFAULT_SEAT_PROFILE_IDS, EMPTY_DEBATER_SKILLS } from './discussionRoomTypes';
import {
  addNextExtraSeatBundle,
  collectBlockedSeats,
  formatActiveModelsKey,
  mergePackDebaterSkills,
  removeAndCompactExtraSeatBundle,
  replaceBlockedSeats,
  replaceDisabledCliSeats,
  resolveInitialDiscussionSeats,
  resolveRound1ModeOrDefault,
  resolveSeatModelFromMap,
  seatIdToRole,
  type DiscussionCoreSeatId,
  type DiscussionEffectsMap,
  type DiscussionModelsMap,
  type DiscussionSeatProfileIdsMap,
} from './discussionRoundtableSeats';
import { resolvePersonaDefaultBinding } from './discussionSeatProfileBinding';
import type {
  DiscussionHarnessTemplate,
  DiscussionParticipantRole,
  DiscussionRoomClient,
} from './runDiscussion';
import { clampModelEffect } from './orchestrationPromptBuilders';
import { describeError } from '../../api/gatewayErrors';

function useAutoReplaceDisabledCliDefaultSeats(params: {
  readonly isIdle: boolean;
  readonly userCustomizedSeatsRef: { readonly current: boolean };
  readonly disabledProviders: ReadonlySet<CliToolKey>;
  readonly models: DiscussionModelsMap;
  readonly effects: DiscussionEffectsMap;
  readonly catalogModels: readonly BenchmarkModelSpec[];
  readonly availabilityMap: ReadonlyMap<string, ModelAvailability>;
  readonly setModels: (next: DiscussionModelsMap) => void;
  readonly setEffects: (next: DiscussionEffectsMap) => void;
}): void {
  const { isIdle, userCustomizedSeatsRef, disabledProviders, models, effects, catalogModels, availabilityMap, setModels, setEffects } = params;
  useEffect(() => {
    if (!isIdle || userCustomizedSeatsRef.current || disabledProviders.size === 0) return;
    const replaced = replaceDisabledCliSeats(models, effects, catalogModels, availabilityMap, disabledProviders);
    if (formatActiveModelsKey(replaced.models) === formatActiveModelsKey(models)) return;
    setModels(replaced.models);
    setEffects(replaced.effects);
  }, [isIdle, userCustomizedSeatsRef, disabledProviders, models, effects, catalogModels, availabilityMap, setModels, setEffects]);
}

function useDiscussionCatalogLoader(params: {
  readonly active: boolean;
  readonly discussionClient: DiscussionRoomClient | undefined;
  readonly discussionPersonas: readonly DiscussionPersonaItem[] | undefined;
  readonly selectedPresetId: string | null;
  readonly setSelectedPresetId: (id: string | null) => void;
  readonly harnessReloadNonce: number;
}) {
  const { active, discussionClient, discussionPersonas, selectedPresetId, setSelectedPresetId, harnessReloadNonce } = params;
  const [harnessRecord, setHarnessRecord] = useState<{ readonly client: DiscussionRoomClient; readonly template: DiscussionHarnessTemplate } | null>(null);
  const [harnessFailure, setHarnessFailure] = useState<{ readonly client: DiscussionRoomClient; readonly message: string } | null>(null);
  const [loadedPersonasRecord, setLoadedPersonasRecord] = useState<{ readonly client: DiscussionRoomClient; readonly items: readonly DiscussionPersonaItem[] } | null>(null);

  useEffect(() => {
    if (!active || discussionClient === undefined) return undefined;
    const activeClient = discussionClient;
    const controller = new AbortController();
    void activeClient.fetchHarness(selectedPresetId, controller.signal)
      .then((loaded) => {
        if (controller.signal.aborted) return;
        setHarnessRecord({ client: activeClient, template: loaded });
        setHarnessFailure(null);
        if (selectedPresetId === null) setSelectedPresetId(loaded.activePresetId);
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setHarnessFailure({
          client: activeClient,
          message: describeError(error, i18n.t('discussionRoom.errors.harnessLoadFailed')),
        });
      });
    return () => { controller.abort(); };
  }, [active, discussionClient, selectedPresetId, harnessReloadNonce, setSelectedPresetId]);

  useEffect(() => {
    if (!active || discussionPersonas !== undefined || discussionClient?.listPersonas === undefined) return undefined;
    const activeClient = discussionClient;
    const listPersonasFn = discussionClient.listPersonas;
    const controller = new AbortController();
    void listPersonasFn(controller.signal)
      .then((response) => {
        if (!controller.signal.aborted) setLoadedPersonasRecord({ client: activeClient, items: response.personas });
      })
      .catch(() => { /* Persona picker remains optional if persona listing fails. */ });
    return () => { controller.abort(); };
  }, [active, discussionPersonas, discussionClient]);

  const harness = discussionClient !== undefined && harnessRecord?.client === discussionClient ? harnessRecord.template : null;
  const harnessError = discussionClient !== undefined && harnessFailure?.client === discussionClient ? harnessFailure.message : null;
  const effectivePersonas = useMemo<readonly DiscussionPersonaItem[]>(
    () => discussionPersonas ?? (discussionClient !== undefined && loadedPersonasRecord?.client === discussionClient ? loadedPersonasRecord.items : []),
    [discussionPersonas, discussionClient, loadedPersonasRecord],
  );
  const triadPersonas = useMemo(
    () => effectivePersonas.filter((p) => (p.roleScope === 'triad' || p.roleScope === 'pack') && (p.seats?.extraDebaters?.length ?? 0) === 0),
    [effectivePersonas],
  );
  return { harness, harnessError, effectivePersonas, triadPersonas };
}

function useDiscussionSeatActions(params: {
  readonly modelCatalog: ModelCatalogSnapshot;
  readonly models: DiscussionModelsMap;
  readonly setModels: React.Dispatch<React.SetStateAction<DiscussionModelsMap>>;
  readonly effects: DiscussionEffectsMap;
  readonly setEffects: React.Dispatch<React.SetStateAction<DiscussionEffectsMap>>;
  readonly seatProfileIds: DiscussionSeatProfileIdsMap;
  readonly setSeatProfileIds: React.Dispatch<React.SetStateAction<DiscussionSeatProfileIdsMap>>;
  readonly assistants: DiscussionAssistantsMap;
  readonly setAssistants: React.Dispatch<React.SetStateAction<DiscussionAssistantsMap>>;
  readonly debaterSkills: Readonly<Record<DiscussionDebaterRole, readonly string[]>>;
  readonly setDebaterSkills: React.Dispatch<React.SetStateAction<Readonly<Record<DiscussionDebaterRole, readonly string[]>>>>;
  readonly setRound1Mode: (mode: DiscussionRound1Mode) => void;
  readonly setSelectedMaxRoundsOverride: (rounds: number | null) => void;
  readonly setEnableWebSearch: (next: boolean) => void;
  readonly userCustomizedSeatsRef: { current: boolean };
  readonly effectivePersonas: readonly DiscussionPersonaItem[];
  readonly selectedTriadPersonaId: string | null;
  readonly profiles: readonly AgentProfileView[];
  readonly resolvedAvailabilityMap: ReadonlyMap<string, ModelAvailability>;
  readonly onDeletePersona: ((personaId: string) => Promise<void>) | undefined;
}) {
  const { modelCatalog, models, setModels, effects, setEffects, seatProfileIds, setSeatProfileIds, assistants, setAssistants, debaterSkills, setDebaterSkills, setRound1Mode, setSelectedMaxRoundsOverride, setEnableWebSearch, userCustomizedSeatsRef, effectivePersonas, selectedTriadPersonaId, profiles, resolvedAvailabilityMap, onDeletePersona } = params;
  return {
    handleChangeSeatModel: (role: DiscussionParticipantRole, nextModel: BenchmarkModelSpec): void => {
      userCustomizedSeatsRef.current = true;
      setModels((prev) => ({ ...prev, [role]: nextModel }));
      setEffects((prev) => ({ ...prev, [role]: nextModel.defaultEffect }));
      setSeatProfileIds((prev) => ({ ...prev, [role]: null }));
    },
    handleChangeSeatEffect: (role: DiscussionParticipantRole, nextEffect: string): void => {
      setEffects((prev) => ({ ...prev, [role]: clampModelEffect(resolveSeatModelFromMap(models, role), nextEffect) }));
      setSeatProfileIds((prev) => ({ ...prev, [role]: null }));
    },
    handleSelectSeatProfile: (role: DiscussionParticipantRole, profileId: string, nextModel: BenchmarkModelSpec, nextEffect: string): void => {
      userCustomizedSeatsRef.current = true;
      setModels((prev) => ({ ...prev, [role]: nextModel }));
      setEffects((prev) => ({ ...prev, [role]: clampModelEffect(nextModel, nextEffect) }));
      setSeatProfileIds((prev) => ({ ...prev, [role]: profileId }));
    },
    handleChangeCoreSeatPersona: (seatId: DiscussionCoreSeatId, personaId: string | null): void => {
      defaultDiscussionPersonaAssignmentsStore.setParticipantPersona(seatId, personaId);
      const persona = personaId !== null ? effectivePersonas.find((i) => i.personaId === personaId) : undefined;
      const binding = resolvePersonaDefaultBinding(persona, profiles, resolvedAvailabilityMap);
      const role = seatIdToRole(seatId);
      if (binding === null || role === null) return;
      userCustomizedSeatsRef.current = true;
      setModels((prev) => ({ ...prev, [role]: binding.model }));
      setEffects((prev) => ({ ...prev, [role]: binding.effect }));
      setSeatProfileIds((prev) => ({ ...prev, [role]: binding.profileId }));
    },
    handleAddDebaterSeat: (): void => {
      const added = addNextExtraSeatBundle({ models, effects, seatProfileIds, assistants, debaterSkills }, modelCatalog, resolvedAvailabilityMap);
      if (added === null) return;
      setModels(added.bundle.models);
      setEffects(added.bundle.effects);
      setSeatProfileIds(added.bundle.seatProfileIds);
      setAssistants(added.bundle.assistants);
      setDebaterSkills(added.bundle.debaterSkills);
    },
    handleRemoveDebaterSeat: (role: DiscussionExtraDebaterRole): void => {
      const compacted = removeAndCompactExtraSeatBundle({ models, effects, seatProfileIds, assistants, debaterSkills }, role, modelCatalog);
      setModels(compacted.bundle.models);
      setEffects(compacted.bundle.effects);
      setSeatProfileIds(compacted.bundle.seatProfileIds);
      setAssistants(compacted.bundle.assistants);
      setDebaterSkills(compacted.bundle.debaterSkills);
      defaultDiscussionPersonaAssignmentsStore.compactRemovedExtraSeat(role, compacted.activeExtrasBefore);
    },
    handleChangeSeatAssistantCount: (role: DiscussionDebaterRole, count: DiscussionAssistantCount): void => { setAssistants((prev) => updateSeatAssistantCount(prev, role, count)); },
    handleChangeSeatAssistantModel: (role: DiscussionDebaterRole, nextModel: BenchmarkModelSpec): void => { setAssistants((prev) => updateSeatAssistantModel(prev, role, nextModel)); },
    handleChangeSeatAssistantEffect: (role: DiscussionDebaterRole, nextEffect: string): void => { setAssistants((prev) => updateSeatAssistantEffect(prev, role, nextEffect)); },
    handleChangeSeatAssistantSkills: (role: DiscussionDebaterRole, nextSkills: readonly string[]): void => { setAssistants((prev) => updateSeatAssistantSkills(prev, role, nextSkills)); },
    handleChangeCoreSeatSkills: (role: DiscussionDebaterRole, nextSkills: readonly string[]): void => { setDebaterSkills((prev) => ({ ...prev, [role]: nextSkills })); },
    handleChangeModeratorSkills: (nextSkills: readonly string[]): void => { defaultDiscussionPersonaAssignmentsStore.setModeratorSkills(nextSkills); },
    handleApplyTriadPersona: (triad: DiscussionPersonaItem): void => {
      const isDeselecting = selectedTriadPersonaId === triad.personaId;
      defaultDiscussionPersonaAssignmentsStore.applyTriadPersona(triad, effectivePersonas);
      if (isDeselecting) return;
      const applied = resolveExactPackApplication({ pack: triad, catalog: effectivePersonas, profiles, currentModels: models, currentEffects: effects, currentSeatProfileIds: seatProfileIds, currentAssistants: assistants });
      userCustomizedSeatsRef.current = true;
      setModels(applied.models);
      setEffects(applied.effects);
      setSeatProfileIds(applied.seatProfileIds);
      setAssistants(applied.assistants);
      setDebaterSkills((prev) => mergePackDebaterSkills(prev, applied));
      if (applied.moderatorSkillIds !== null) defaultDiscussionPersonaAssignmentsStore.setModeratorSkills(applied.moderatorSkillIds);
      if (applied.moderatorPromptId !== null) defaultDiscussionPersonaAssignmentsStore.setModeratorSystemPrompt(applied.moderatorPromptId);
      if (applied.maxRounds !== null) setSelectedMaxRoundsOverride(applied.maxRounds);
      if (applied.enableWebSearch !== null) setEnableWebSearch(applied.enableWebSearch);
      setRound1Mode(resolveRound1ModeOrDefault(applied.round1Mode));
    },
    handleDeletePackFromSetup: onDeletePersona === undefined ? undefined : async (personaId: string): Promise<void> => {
      await onDeletePersona(personaId);
      defaultDiscussionPersonaAssignmentsStore.evictDeletedPersona(personaId);
    },
    handleAutoReplaceBlockedSeats: (): void => {
      const replaced = replaceBlockedSeats(models, effects, modelCatalog.models, resolvedAvailabilityMap);
      setModels(replaced.models);
      setEffects(replaced.effects);
    },
  };
}

export function useDiscussionSetupState(params: {
  readonly active: boolean;
  readonly isIdle: boolean;
  readonly isArenaMode: boolean;
  readonly isSubmitting: boolean;
  readonly modelCatalog: ModelCatalogSnapshot;
  readonly modelAvailability: ReadonlyMap<string, ModelAvailability> | undefined;
  readonly quotaUsage: CliQuotaUsage | undefined;
  readonly cliSettings: CliSettingsResponse | null;
  readonly discussionClient: DiscussionRoomClient | undefined;
  readonly discussionPersonas: readonly DiscussionPersonaItem[] | undefined;
  readonly moderatorSystemPrompts: readonly ModeratorSystemPromptItem[] | undefined;
  readonly onDeletePersona: ((personaId: string) => Promise<void>) | undefined;
  readonly profiles: readonly AgentProfileView[];
  readonly skills: readonly WorkspaceSkillView[];
  readonly skillPackages: readonly SkillPackageItem[];
}) {
  const { t } = useTranslation();
  const uiLocale = currentLocale();
  const resolvedAvailabilityMap = useMemo(
    () => params.modelAvailability ?? buildModelAvailabilityMap(params.modelCatalog.models, params.quotaUsage?.data ?? null, params.cliSettings, uiLocale),
    [params.modelAvailability, params.modelCatalog.models, params.quotaUsage?.data, params.cliSettings, uiLocale],
  );
  const disabledCliProviders = useMemo(() => collectDisabledCliProviders(params.cliSettings), [params.cliSettings]);
  const [goal, setGoal] = useState('');
  const [models, setModels] = useState<DiscussionModelsMap>(() => resolveInitialDiscussionSeats(params.modelCatalog, resolvedAvailabilityMap, disabledCliProviders).models);
  const [effects, setEffects] = useState<DiscussionEffectsMap>(() => resolveInitialDiscussionSeats(params.modelCatalog, resolvedAvailabilityMap, disabledCliProviders).effects);
  const userCustomizedSeatsRef = useRef(false);
  const [seatProfileIds, setSeatProfileIds] = useState<DiscussionSeatProfileIdsMap>(DEFAULT_SEAT_PROFILE_IDS);
  const [assistants, setAssistants] = useState<DiscussionAssistantsMap>(() => createDefaultDiscussionAssistants(undefined, params.modelCatalog));
  const [round1Mode, setRound1Mode] = useState<DiscussionRound1Mode>('parallel');
  const [selectedMaxRoundsOverride, setSelectedMaxRoundsOverride] = useState<number | null>(null);
  const [enableWebSearch, setEnableWebSearch] = useState(true);
  const [webSearchBurstKey, setWebSearchBurstKey] = useState(0);
  const [enableUiMockups, setEnableUiMockups] = useState(false);
  const [contextPreset, setContextPreset] = useState<DiscussionContextPreset>('standard');
  const [attachedSkillIds, setAttachedSkillIds] = useState<readonly string[]>([]);
  const [debaterSkills, setDebaterSkills] = useState<Readonly<Record<DiscussionDebaterRole, readonly string[]>>>(EMPTY_DEBATER_SKILLS);
  const [skillPopoverManualOpen, setSkillPopoverManualOpen] = useState(false);
  const [selectedPresetId, setSelectedPresetId] = useState<string | null>(null);
  const [harnessReloadNonce, setHarnessReloadNonce] = useState(0);
  const goalInput = useRef<HTMLTextAreaElement>(null);
  const skillPickerContainerRef = useRef<HTMLDivElement>(null);
  const starterImageInputRef = useRef<HTMLInputElement | null>(null);
  const starterImages = useImageAttachments(params.isSubmitting, starterImageInputRef);
  const starterPastedDocs = usePastedTextAttachments(params.isSubmitting);

  const { seatPersonaIds: selectedPersonaIds, triadPersonaId: selectedTriadPersonaId, moderatorSkillIds, moderatorSystemPromptId: storedModeratorPromptId } = useDiscussionPersonaAssignments();
  const selectedModeratorPromptId = storedModeratorPromptId ?? 'inquiry';
  const effectiveModeratorPrompts = useModeratorSystemPromptsCatalog(params.active, params.moderatorSystemPrompts, params.discussionClient);
  const catalog = useDiscussionCatalogLoader({ active: params.active, discussionClient: params.discussionClient, discussionPersonas: params.discussionPersonas, selectedPresetId, setSelectedPresetId, harnessReloadNonce });

  useAutoReplaceDisabledCliDefaultSeats({ isIdle: params.isIdle, userCustomizedSeatsRef, disabledProviders: disabledCliProviders, models, effects, catalogModels: params.modelCatalog.models, availabilityMap: resolvedAvailabilityMap, setModels, setEffects });

  const quotaSummaries = useMemo(() => buildQuotaGroupSummaries(params.quotaUsage?.data ?? null, params.cliSettings, uiLocale), [params.quotaUsage?.data, params.cliSettings, uiLocale]);
  const hasKnownAvailability = params.quotaUsage?.data != null || params.cliSettings !== null || Array.from(resolvedAvailabilityMap.values()).some((item) => item.status !== 'unknown');
  const blockedSeats = useMemo(() => collectBlockedSeats(models, resolvedAvailabilityMap, (role) => t(`discussionRoom.role.${role}`)), [models, resolvedAvailabilityMap, t]);
  const triggerMatch = useMemo(() => detectSkillTrigger(goal), [goal]);
  const skillPopoverOpen = !params.isArenaMode && (skillPopoverManualOpen || triggerMatch !== null);
  const skillFilterQuery = (triggerMatch?.query ?? '').trim().toLowerCase();

  useEffect(() => {
    if (!skillPopoverOpen) return undefined;
    const handlePointerDown = (event: PointerEvent): void => {
      const container = skillPickerContainerRef.current;
      if (container !== null && event.target instanceof Node && !container.contains(event.target)) setSkillPopoverManualOpen(false);
    };
    document.addEventListener('pointerdown', handlePointerDown);
    return () => { document.removeEventListener('pointerdown', handlePointerDown); };
  }, [skillPopoverOpen]);

  const matchingPackages = useMemo(() => params.skillPackages.filter((pkg) => skillFilterQuery.length === 0 || pkg.packageId.toLowerCase().includes(skillFilterQuery) || pkg.displayName.toLowerCase().includes(skillFilterQuery) || pkg.skillIds.some((id) => id.toLowerCase().includes(skillFilterQuery))), [params.skillPackages, skillFilterQuery]);
  const matchingSkills = useMemo(() => params.skills.filter((skill) => skillFilterQuery.length === 0 || skill.id.toLowerCase().includes(skillFilterQuery) || skill.name.toLowerCase().includes(skillFilterQuery) || skill.description.toLowerCase().includes(skillFilterQuery)), [params.skills, skillFilterQuery]);

  const stripTrailingSkillTrigger = (): void => { if (triggerMatch !== null) setGoal((prev) => prev.slice(0, triggerMatch.startIndex).trimEnd()); };
  const seatActions = useDiscussionSeatActions({
    modelCatalog: params.modelCatalog, models, setModels, effects, setEffects, seatProfileIds, setSeatProfileIds,
    assistants, setAssistants, debaterSkills, setDebaterSkills, setRound1Mode, setSelectedMaxRoundsOverride,
    setEnableWebSearch, userCustomizedSeatsRef, effectivePersonas: catalog.effectivePersonas,
    selectedTriadPersonaId, profiles: params.profiles, resolvedAvailabilityMap, onDeletePersona: params.onDeletePersona,
  });

  return {
    resolvedAvailabilityMap, goal, setGoal, models, setModels, effects, setEffects, seatProfileIds, assistants, round1Mode, setRound1Mode, setSelectedMaxRoundsOverride,
    enableWebSearch, setEnableWebSearch, webSearchBurstKey, setWebSearchBurstKey, enableUiMockups, setEnableUiMockups,
    contextPreset, setContextPreset, attachedSkillIds, debaterSkills, setSkillPopoverManualOpen,
    selectedPresetId, setSelectedPresetId, setHarnessReloadNonce, goalInput, skillPickerContainerRef, starterImageInputRef,
    starterImages, starterPastedDocs, selectedPersonaIds, selectedTriadPersonaId, moderatorSkillIds, selectedModeratorPromptId,
    effectiveModeratorPrompts, ...catalog, effectiveMaxRounds: selectedMaxRoundsOverride ?? catalog.harness?.defaultMaxRounds ?? 2,
    quotaSummaries, hasKnownAvailability, blockedSeats, hasBlockedSeats: blockedSeats.length > 0, skillPopoverOpen,
    matchingPackages, matchingSkills, ...seatActions,
    attachSkillId: (skillId: string): void => {
      setAttachedSkillIds((prev) => prev.includes(skillId) ? prev : [...prev, skillId]);
      stripTrailingSkillTrigger();
      setSkillPopoverManualOpen(false);
      requestAnimationFrame(() => goalInput.current?.focus());
    },
    attachSkillPackage: (pkg: SkillPackageItem): void => {
      setAttachedSkillIds((prev) => {
        const merged = new Set(prev);
        for (const id of pkg.skillIds) merged.add(id);
        return Array.from(merged);
      });
      stripTrailingSkillTrigger();
      setSkillPopoverManualOpen(false);
      requestAnimationFrame(() => goalInput.current?.focus());
    },
    removeSkillId: (skillId: string): void => { setAttachedSkillIds((prev) => prev.filter((id) => id !== skillId)); },
    resetSetupForNewSession: (): void => {
      setGoal('');
      setSkillPopoverManualOpen(false);
      userCustomizedSeatsRef.current = false;
      requestAnimationFrame(() => goalInput.current?.focus());
    },
    focusGoalInput: (): void => { requestAnimationFrame(() => goalInput.current?.focus()); },
    applySetupFromSession: (incoming: DiscussionSessionSnapshot): void => {
      setSkillPopoverManualOpen(false);
      setGoal(incoming.goal);
      setModels(incoming.models);
      setEffects(incoming.effects);
      setAssistants(resolveAssistantsOrDefault(incoming.assistants));
      setRound1Mode(resolveRound1ModeOrDefault(incoming.round1Mode));
      userCustomizedSeatsRef.current = true;
      setAttachedSkillIds(incoming.attachedSkillIds);
      if (incoming.presetId !== undefined) setSelectedPresetId(incoming.presetId);
      if (incoming.maxRounds !== undefined) setSelectedMaxRoundsOverride(incoming.maxRounds);
      if (incoming.enableWebSearch !== undefined) setEnableWebSearch(incoming.enableWebSearch);
      setEnableUiMockups(incoming.enableUiMockups === true);
      setContextPreset(resolveDiscussionContextPreset(incoming.contextPreset));
    },
  };
}
