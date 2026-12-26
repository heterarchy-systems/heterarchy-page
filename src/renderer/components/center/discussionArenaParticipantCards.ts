import type { TFunction } from 'i18next';
import type {
  DiscussionAppliedPersonas,
  DiscussionAssistantReceipt,
  DiscussionMultipartySessionFields,
  DiscussionSpec,
} from '../../api/types';
import {
  findBenchmarkModelByIdOrName,
  type BenchmarkModelSpec,
  type ModelProviderFamilyTab,
} from '../../config/modelCatalog';
import type { DiscussionAssistantsMap, DiscussionDebaterRole } from './discussionAssistantConfig';
import type {
  DiscussionActiveStep,
  DiscussionParticipantRole,
  DiscussionTurn,
} from './discussionClientContracts';
import {
  DISCUSSION_DEBATER_ROLES,
  getActiveArenaParticipantRoles,
  resolveSeatEffectFromMap,
  resolveSeatModelFromMap,
  type DiscussionEffectsMap,
  type DiscussionModelsMap,
} from './discussionRoundtableSeats';

export interface DiscussionParticipantCardItem {
  readonly id: string;
  readonly filterId: string;
  readonly legacyRole: DiscussionParticipantRole | null;
  readonly testId: string;
  readonly displayName: string;
  readonly monogram: string;
  readonly isModerator: boolean;
  readonly modelId: string;
  readonly modelDisplayName: string;
  readonly provider: ModelProviderFamilyTab;
  readonly effect: string;
  readonly isSpeaking: boolean;
  readonly statusText: string;
  readonly assistantCount: number;
  readonly assistantRunningCount: number;
  readonly assistantBadgeRole: DiscussionDebaterRole | null;
  readonly personaBadgeTestId: string | null;
  readonly personaBadgeLabel: string | null;
  readonly latestTurnSeq: number | null;
}

export type TurnRoleTagId =
  | 'opening'
  | 'issues'
  | 'cross'
  | 'revise'
  | 'synthesis'
  | 'intervention'
  | 'interim'
  | 'rebuttal';

/** Display-name keys for canonical seat ids under `discussionArena.presentation.*`. */
const LEGACY_ROLE_NAME_KEYS = {
  moderator: 'moderator',
  a: 'participantA',
  b: 'participantB',
  c: 'participantC',
  d: 'participantD',
  e: 'participantE',
} as const satisfies Readonly<Record<DiscussionParticipantRole, string>>;

export function extractMonogram(name: string, t: TFunction): string {
  const cleaned = name.trim();
  const fallback = t('discussionArena.presentation.monogramFallback');
  if (cleaned.length === 0) {
    return fallback;
  }
  return Array.from(cleaned)[0] ?? fallback;
}

function isRebuttalTurn(phaseId: string, title: string): boolean {
  return phaseId.includes('rebuttal') || title.includes('반론');
}

export function resolveTurnRoleTagId(turn: DiscussionTurn): TurnRoleTagId {
  if (turn.role === 'human') {
    return 'intervention';
  }
  const phaseId = (turn.phaseId ?? '').toLowerCase();
  const title = (turn.phaseTitle ?? '').trim();
  if (phaseId.includes('opening') || title.includes('초안') || title.includes('발제')) {
    return 'opening';
  }
  if (phaseId.includes('issue') || title.includes('쟁점')) {
    return 'issues';
  }
  if (phaseId.includes('cross') || title.includes('질문')) {
    return 'cross';
  }
  if (phaseId.includes('draft') || phaseId.includes('stance') || title.includes('수정')) {
    return 'revise';
  }
  if (phaseId.includes('synthesis') || title.includes('결론') || title.includes('종합')) {
    return 'synthesis';
  }
  if (turn.role === 'moderator') {
    return 'interim';
  }
  if (isRebuttalTurn(phaseId, title)) {
    return 'rebuttal';
  }
  return turn.role === 'b' ? 'rebuttal' : 'opening';
}

export function resolveTurnRoleTag(turn: DiscussionTurn, t: TFunction): string {
  return t(`discussionArena.presentation.tag.${resolveTurnRoleTagId(turn)}`);
}

function buildParticipantStatusText(input: {
  readonly isSpeaking: boolean;
  readonly runningScouts: number;
  readonly lastTurn: DiscussionTurn | undefined;
  readonly isModerator: boolean;
  readonly hasConclusion: boolean;
  readonly running: boolean;
  readonly t: TFunction;
}): string {
  if (input.isSpeaking) {
    return input.t('discussionArena.presentation.statusWriting');
  }
  if (input.runningScouts > 0) {
    const scoutKey = input.lastTurn !== undefined ? 'statusQuestionScouting' : 'statusScouting';
    return input.t(`discussionArena.presentation.${scoutKey}`, { count: input.runningScouts });
  }
  if (input.isModerator && input.hasConclusion && !input.running) {
    return input.t('discussionArena.presentation.statusSynthesisDone');
  }
  if (input.lastTurn !== undefined) {
    const tagId = resolveTurnRoleTagId(input.lastTurn);
    if (tagId === 'interim' || tagId === 'issues') {
      return input.t('discussionArena.presentation.statusInterim');
    }
    if (tagId === 'rebuttal') {
      return input.t('discussionArena.presentation.statusRebuttalSent');
    }
    if (tagId === 'cross') {
      return input.t('discussionArena.presentation.statusQuestionSent');
    }
    return input.t('discussionArena.presentation.statusTagDone', {
      tag: input.t(`discussionArena.presentation.tag.${tagId}`),
    });
  }
  return input.t('discussionArena.presentation.statusWaiting');
}

function resolveSpecCardTestId(
  isModerator: boolean,
  legacyRole: DiscussionParticipantRole | null,
  participantId: string,
): string {
  if (isModerator) {
    return 'discussion-arena-moderator-rostrum';
  }
  if (legacyRole !== null) {
    return `discussion-wing-${legacyRole}`;
  }
  return `discussion-participant-card-${participantId}`;
}

function resolveAppliedPersonaName(
  role: DiscussionParticipantRole | null,
  appliedPersonas?: DiscussionAppliedPersonas,
): string | null {
  if (role === null) {
    return null;
  }
  return appliedPersonas?.[role]?.displayName ?? null;
}

function resolvePersonaBadgeFields(
  personaLabel: string | null,
  legacyRole: DiscussionParticipantRole | null,
): {
  readonly personaBadgeTestId: string | null;
  readonly personaBadgeLabel: string | null;
} {
  return {
    personaBadgeTestId:
      personaLabel !== null && legacyRole !== null
        ? `discussion-seat-persona-badge-${legacyRole}`
        : null,
    personaBadgeLabel: personaLabel,
  };
}

function resolveAssistantBadgeRole(
  legacyRole: DiscussionParticipantRole | null,
): DiscussionDebaterRole | null {
  return legacyRole !== null && legacyRole !== 'moderator' ? legacyRole : null;
}

function countRunningScoutsForSeat(
  receipts: readonly DiscussionAssistantReceipt[],
  participantId: string,
): number {
  let count = 0;
  for (const receipt of receipts) {
    if (receipt.participantId === participantId && receipt.status === 'running') {
      count += 1;
    }
  }
  return count;
}

function findLastTurnForSeat(
  turns: readonly DiscussionTurn[],
  participantId: string,
  legacyRole: DiscussionParticipantRole | null,
): DiscussionTurn | undefined {
  for (let i = turns.length - 1; i >= 0; i -= 1) {
    const turn = turns[i];
    if (turn === undefined) {
      continue;
    }
    if (turn.participantId === participantId) {
      return turn;
    }
    if (turn.participantId === undefined && legacyRole !== null && turn.role === legacyRole) {
      return turn;
    }
  }
  return undefined;
}

function buildSpecParticipantCard(input: {
  readonly seat: DiscussionSpec['participants'][number];
  readonly legacyRole: DiscussionParticipantRole | null;
  readonly appliedPersonas?: DiscussionAppliedPersonas;
  readonly receipts: readonly DiscussionAssistantReceipt[];
  readonly activeIds: ReadonlySet<string>;
  readonly turns: readonly DiscussionTurn[];
  readonly running: boolean;
  readonly hasConclusion: boolean;
  readonly t: TFunction;
}): DiscussionParticipantCardItem {
  const { seat, legacyRole, t } = input;
  const isModerator = seat.role === 'moderator';
  const personaLabel =
    seat.personaSnapshot?.displayName ?? resolveAppliedPersonaName(legacyRole, input.appliedPersonas);
  const displayName =
    personaLabel ?? (isModerator ? t('discussionArena.presentation.moderator') : seat.displayName);
  const isSpeaking =
    input.running &&
    (input.activeIds.has(seat.participantId) ||
      (legacyRole !== null && input.activeIds.has(legacyRole)));
  const lastTurn = findLastTurnForSeat(input.turns, seat.participantId, legacyRole);
  const runningScouts = countRunningScoutsForSeat(input.receipts, seat.participantId);
  const catalogModel = findBenchmarkModelByIdOrName(seat.modelId);
  return {
    id: seat.participantId,
    filterId: seat.participantId,
    legacyRole,
    testId: resolveSpecCardTestId(isModerator, legacyRole, seat.participantId),
    displayName,
    monogram: extractMonogram(displayName, t),
    isModerator,
    modelId: seat.modelId,
    modelDisplayName: catalogModel?.displayName ?? seat.modelId,
    provider: catalogModel?.provider ?? seat.provider,
    effect: seat.effect,
    isSpeaking,
    statusText: buildParticipantStatusText({
      isSpeaking,
      runningScouts,
      lastTurn,
      isModerator,
      hasConclusion: input.hasConclusion,
      running: input.running,
      t,
    }),
    assistantCount: seat.assistantCount,
    assistantRunningCount: runningScouts,
    assistantBadgeRole: resolveAssistantBadgeRole(legacyRole),
    ...resolvePersonaBadgeFields(personaLabel, legacyRole),
    latestTurnSeq: lastTurn?.turnSeq ?? null,
  };
}

function resolveLegacyRoleDisplayName(
  role: DiscussionParticipantRole,
  t: TFunction,
  appliedPersonas?: DiscussionAppliedPersonas,
): string {
  const persona = resolveAppliedPersonaName(role, appliedPersonas);
  if (persona !== null) {
    return persona;
  }
  return t(`discussionArena.presentation.${LEGACY_ROLE_NAME_KEYS[role]}`);
}

function resolveLegacyAssistantCount(
  role: DiscussionParticipantRole,
  assistants?: DiscussionAssistantsMap,
): number {
  if (role === 'moderator') {
    return 0;
  }
  return assistants?.[role]?.count ?? 0;
}

function buildLegacyParticipantCard(input: {
  readonly role: DiscussionParticipantRole;
  readonly model: BenchmarkModelSpec;
  readonly effect: string;
  readonly appliedPersonas?: DiscussionAppliedPersonas;
  readonly assistants?: DiscussionAssistantsMap;
  readonly activeIds: ReadonlySet<string>;
  readonly turns: readonly DiscussionTurn[];
  readonly running: boolean;
  readonly hasConclusion: boolean;
  readonly t: TFunction;
}): DiscussionParticipantCardItem {
  const { role, model, t } = input;
  const isModerator = role === 'moderator';
  const displayName = resolveLegacyRoleDisplayName(role, t, input.appliedPersonas);
  const isSpeaking = input.running && input.activeIds.has(role);
  const lastTurn = input.turns.filter((turn) => turn.role === role).at(-1);
  const appliedPersonaLabel = resolveAppliedPersonaName(role, input.appliedPersonas);
  return {
    id: role,
    filterId: role,
    legacyRole: role,
    testId: isModerator ? 'discussion-arena-moderator-rostrum' : `discussion-wing-${role}`,
    displayName,
    monogram: extractMonogram(displayName, t),
    isModerator,
    modelId: model.id,
    modelDisplayName: model.displayName,
    provider: model.provider,
    effect: input.effect,
    isSpeaking,
    statusText: buildParticipantStatusText({
      isSpeaking,
      runningScouts: 0,
      lastTurn,
      isModerator,
      hasConclusion: input.hasConclusion,
      running: input.running,
      t,
    }),
    assistantCount: resolveLegacyAssistantCount(role, input.assistants),
    assistantRunningCount: 0,
    assistantBadgeRole: resolveAssistantBadgeRole(role),
    ...resolvePersonaBadgeFields(appliedPersonaLabel, role),
    latestTurnSeq: lastTurn?.turnSeq ?? null,
  };
}

export function buildDiscussionParticipantCards(input: {
  readonly models: DiscussionModelsMap;
  readonly effects: DiscussionEffectsMap;
  readonly appliedPersonas?: DiscussionAppliedPersonas | undefined;
  readonly assistants?: DiscussionAssistantsMap | undefined;
  readonly multiparty?: DiscussionMultipartySessionFields | undefined;
  readonly activeSteps: readonly DiscussionActiveStep[];
  readonly turns: readonly DiscussionTurn[];
  readonly running: boolean;
  readonly hasConclusion: boolean;
  readonly t: TFunction;
}): readonly DiscussionParticipantCardItem[] {
  const spec = input.multiparty?.spec ?? null;
  const receipts = input.multiparty?.assistantReceipts ?? [];
  const activeIds = new Set<string>();
  for (const step of input.activeSteps) {
    activeIds.add(step.role);
    if (step.participantId !== undefined && step.participantId !== null) {
      activeIds.add(step.participantId);
    }
  }

  if (spec !== null && spec.participants.length > 0) {
    const ordered = [
      ...spec.participants.filter((seat) => seat.role === 'moderator'),
      ...spec.participants.filter((seat) => seat.role !== 'moderator'),
    ];
    let debaterIdx = 0;
    return ordered.map((seat) => {
      const legacyRole: DiscussionParticipantRole | null =
        seat.role === 'moderator' ? 'moderator' : (DISCUSSION_DEBATER_ROLES[debaterIdx] ?? null);
      if (seat.role !== 'moderator') {
        debaterIdx += 1;
      }
      return buildSpecParticipantCard({
        seat,
        legacyRole,
        ...(input.appliedPersonas !== undefined ? { appliedPersonas: input.appliedPersonas } : {}),
        receipts,
        activeIds,
        turns: input.turns,
        running: input.running,
        hasConclusion: input.hasConclusion,
        t: input.t,
      });
    });
  }

  const activeRoles = getActiveArenaParticipantRoles(input.models);
  return activeRoles.map((role) =>
    buildLegacyParticipantCard({
      role,
      model: resolveSeatModelFromMap(input.models, role),
      effect: resolveSeatEffectFromMap(input.models, input.effects, role),
      ...(input.appliedPersonas !== undefined ? { appliedPersonas: input.appliedPersonas } : {}),
      ...(input.assistants !== undefined ? { assistants: input.assistants } : {}),
      activeIds,
      turns: input.turns,
      running: input.running,
      hasConclusion: input.hasConclusion,
      t: input.t,
    }),
  );
}

export function formatParticipantDisplayNameById(
  participantId: string,
  spec: DiscussionSpec | null | undefined,
  t: TFunction,
): string {
  const seat = spec?.participants.find((item) => item.participantId === participantId);
  if (seat !== undefined) {
    return seat.personaSnapshot?.displayName ?? seat.displayName;
  }
  if (
    participantId === 'moderator' ||
    participantId === 'a' ||
    participantId === 'b' ||
    participantId === 'c' ||
    participantId === 'd' ||
    participantId === 'e'
  ) {
    return t(`discussionArena.presentation.${LEGACY_ROLE_NAME_KEYS[participantId]}`);
  }
  return participantId;
}
