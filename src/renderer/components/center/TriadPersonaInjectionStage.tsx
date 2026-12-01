import { useEffect, useId, useMemo, useState, type ReactElement, type ReactNode } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import type { DiscussionPersonaItem, DiscussionPersonaRoleScope } from '../../api/types';
import {
  defaultDiscussionPersonaAssignmentsStore,
  useDiscussionPersonaAssignments,
  type DiscussionPersonaAssignmentsStore,
  type TriadSeatRole,
} from '../../stores/discussionPersonaAssignmentsStore';
import {
  CheckIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  CloseIcon,
  PlusIcon,
  ProfilesIcon,
  RefreshIcon,
  SearchIcon,
  SkillsLayersIcon,
  SwarmNodesIcon,
  TrashIcon,
} from '../icons/MonolineIcons';
import type { WorkspaceSkillView } from '../types/uiModels';
import { PersonaCategoryBadges, PersonaCategoryFilterBar } from './PersonaCategoryFilterBar';
import {
  filterPackPersonas,
  filterPersonasByCategory,
  filterSinglePersonasForSeat,
} from './personaCategoryHelpers';

export const RECOMMENDED_MODERATOR_SKILL_ID = 'discussion-neutral-moderator';

const FALLBACK_MODERATOR_SKILL: WorkspaceSkillView = {
  id: RECOMMENDED_MODERATOR_SKILL_ID,
  name: RECOMMENDED_MODERATOR_SKILL_ID,
  description:
    '토론 중재자(Moderator) 전용 중립 진행·스티어링 스킬. 참가자 A·B의 주제 이탈을 복귀시키고 개인 견해 없이 주제를 정돈합니다.',
  scope: 'global',
  relativePath: '.agents/skills/discussion-neutral-moderator/SKILL.md',
};

export interface TriadPersonaInjectionStageProps {
  readonly personas: readonly DiscussionPersonaItem[] | undefined;
  readonly availableSkills?: readonly WorkspaceSkillView[] | undefined;
  readonly store?: DiscussionPersonaAssignmentsStore | undefined;
  readonly onDeletePersona?: ((personaId: string) => Promise<void>) | undefined;
  readonly onRefreshPersonas?: (() => void) | undefined;
  readonly onNotifyFeedback?: ((kind: 'success' | 'error', message: string) => void) | undefined;
  readonly bottomSlot?: ReactNode | undefined;
}

interface SeatMeta {
  readonly role: TriadSeatRole;
  readonly label: string;
  readonly shortLabel: string;
  readonly subtitle: string;
  readonly cardToneClass: string;
  readonly dotClass: string;
  readonly ringBorderClass: string;
  readonly badgeClass: string;
}

const SEAT_META_BY_ROLE: Readonly<Record<TriadSeatRole, SeatMeta>> = {
  moderator: {
    role: 'moderator',
    label: '중재자',
    shortLabel: '중재자',
    subtitle: '균형 · 합의 도출',
    cardToneClass: 'triad-persona-circle-moderator',
    dotClass: 'bg-[var(--debate-butter-accent)]',
    ringBorderClass: 'border-[var(--debate-butter-accent)]/60',
    badgeClass: 'bg-[var(--debate-butter-soft)] text-[var(--debate-butter-ink)]',
  },
  a: {
    role: 'a',
    label: '참가자 A',
    shortLabel: 'A 좌석',
    subtitle: '제안 · 핵심 논리',
    cardToneClass: 'triad-persona-circle-a',
    dotClass: 'bg-[var(--debate-sage-accent)]',
    ringBorderClass: 'border-[var(--debate-sage-accent)]/60',
    badgeClass: 'bg-[var(--debate-sage-soft)] text-[var(--debate-sage-ink)]',
  },
  b: {
    role: 'b',
    label: '참가자 B',
    shortLabel: 'B 좌석',
    subtitle: '대안 · 반론 검증',
    cardToneClass: 'triad-persona-circle-b',
    dotClass: 'bg-[var(--debate-lavender-accent)]',
    ringBorderClass: 'border-[var(--debate-lavender-accent)]/60',
    badgeClass: 'bg-[var(--debate-lavender-soft)] text-[var(--debate-lavender-ink)]',
  },
};

const SEAT_TAB_ORDER: readonly SeatMeta[] = [
  SEAT_META_BY_ROLE.moderator,
  SEAT_META_BY_ROLE.a,
  SEAT_META_BY_ROLE.b,
];

const PERSONA_ROLE_SCOPE_META: Readonly<
  Record<DiscussionPersonaRoleScope, { readonly label: string; readonly badgeClass: string }>
> = {
  any: { label: '공통', badgeClass: 'bg-[var(--secondary)] text-[var(--foreground)]' },
  a: { label: '참가자 A', badgeClass: 'bg-[var(--debate-sage-soft)] text-[var(--debate-sage-ink)]' },
  b: { label: '참가자 B', badgeClass: 'bg-[var(--debate-lavender-soft)] text-[var(--debate-lavender-ink)]' },
  moderator: { label: '중재자', badgeClass: 'bg-[var(--debate-butter-soft)] text-[var(--debate-butter-ink)]' },
  triad: { label: '3인 세트', badgeClass: 'bg-[var(--link-soft)] text-[var(--link)]' },
  debater: { label: '토론자', badgeClass: 'bg-[var(--debate-sage-soft)] text-[var(--debate-sage-ink)]' },
  pack: { label: '다자 팩', badgeClass: 'bg-[var(--link-soft)] text-[var(--link)]' },
};

/**
 * Cohesive Single-Frame Triad Persona & Moderator Skill Workbench:
 * - Left (5 cols): Tightly grouped flow-locked 3-Seat Triad ("중재자" top with top-center `+` button
 *   to assign Moderator Skills + Persona together, "참가자 A" & "참가자 B" bottom) joined by
 *   precision orthogonal T-rails and a straight horizontal peer bridge.
 * - Right (7 cols): Contextual One-Click Seat Persona Library synced with the selected seat.
 * - Bottom Slot: Integrated `.toml` quick-import & collapsible authoring bar inside the same frame.
 */
export function TriadPersonaInjectionStage({
  personas = [],
  availableSkills = [],
  store = defaultDiscussionPersonaAssignmentsStore,
  onDeletePersona,
  onRefreshPersonas,
  onNotifyFeedback,
  bottomSlot,
}: TriadPersonaInjectionStageProps): ReactElement {
  const reduceMotion = useReducedMotion() === true;
  const gradientPrefix = useId();
  const railGradId = `${gradientPrefix}-t-rail`;
  const peerGradId = `${gradientPrefix}-peer-rail`;

  const { seatPersonaIds, triadPersonaId, moderatorSkillIds } =
    useDiscussionPersonaAssignments(store);
  const [focusedSeatRole, setFocusedSeatRole] = useState<TriadSeatRole>('moderator');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [quickDrawerRole, setQuickDrawerRole] = useState<TriadSeatRole | null>(null);
  const [moderatorPlusOpen, setModeratorPlusOpen] = useState(false);
  const [skillQuery, setSkillQuery] = useState('');
  const [hoveredSeatRole, setHoveredSeatRole] = useState<TriadSeatRole | null>(null);
  const [expandedIds, setExpandedIds] = useState<ReadonlySet<string>>(() => new Set());
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [burstByRole, setBurstByRole] = useState<Readonly<Record<TriadSeatRole, number>>>({
    a: 0,
    moderator: 0,
    b: 0,
  });

  useEffect(() => {
    if (quickDrawerRole === null && !moderatorPlusOpen) {
      return undefined;
    }
    const onKeyDown = (event: globalThis.KeyboardEvent): void => {
      if (event.key === 'Escape') {
        setQuickDrawerRole(null);
        setModeratorPlusOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [moderatorPlusOpen, quickDrawerRole]);

  const mergedSkillsCatalog: readonly WorkspaceSkillView[] = useMemo(() => {
    const byKey = new Map<string, WorkspaceSkillView>();
    byKey.set(FALLBACK_MODERATOR_SKILL.id.toLowerCase(), FALLBACK_MODERATOR_SKILL);
    for (const item of availableSkills) {
      if (item.id.startsWith('.system/')) {
        continue;
      }
      const canonicalId = item.id.startsWith('.agents/skills/')
        ? item.id.slice('.agents/skills/'.length)
        : item.id;
      const key = canonicalId.trim().toLowerCase();
      if (key.length === 0 || byKey.has(key)) {
        continue;
      }
      byKey.set(key, canonicalId === item.id ? item : { ...item, id: canonicalId });
    }
    const all = Array.from(byKey.values());
    return all.sort((left, right) => {
      const leftRec = left.id === RECOMMENDED_MODERATOR_SKILL_ID ? 0 : 1;
      const rightRec = right.id === RECOMMENDED_MODERATOR_SKILL_ID ? 0 : 1;
      if (leftRec !== rightRec) {
        return leftRec - rightRec;
      }
      const leftEquipped = moderatorSkillIds.includes(left.id) ? 0 : 1;
      const rightEquipped = moderatorSkillIds.includes(right.id) ? 0 : 1;
      if (leftEquipped !== rightEquipped) {
        return leftEquipped - rightEquipped;
      }
      return left.id.localeCompare(right.id);
    });
  }, [availableSkills, moderatorSkillIds]);

  const filteredSkillsCatalog = useMemo(() => {
    const q = skillQuery.trim().toLowerCase();
    if (q.length === 0) {
      return mergedSkillsCatalog;
    }
    return mergedSkillsCatalog.filter(
      (sk) =>
        sk.id.toLowerCase().includes(q) ||
        sk.name.toLowerCase().includes(q) ||
        sk.description.toLowerCase().includes(q),
    );
  }, [mergedSkillsCatalog, skillQuery]);

  const singlePersonasForSeat = (role: TriadSeatRole): readonly DiscussionPersonaItem[] =>
    filterSinglePersonasForSeat(personas, role);
  const triadPacks = filterPackPersonas(personas);
  const visibleLibraryPersonas = filterPersonasByCategory(personas, selectedCategory);

  const findPersona = (personaId: string | null): DiscussionPersonaItem | null =>
    personaId === null ? null : (personas.find((item) => item.personaId === personaId) ?? null);

  const triggerSeatBurst = (roles: readonly TriadSeatRole[]): void => {
    setBurstByRole((prev) => {
      const next = { ...prev };
      for (const role of roles) next[role] = prev[role] + 1;
      return next;
    });
  };

  const handleSelectSinglePersona = (role: TriadSeatRole, personaId: string | null): void => { store.setSeatPersona(role, personaId); setFocusedSeatRole(role); triggerSeatBurst([role]); };
  const handleSelectTriadPack = (triad: DiscussionPersonaItem): void => { store.applyTriadPersona(triad, personas); triggerSeatBurst(['a', 'moderator', 'b']); };
  const handleToggleModeratorSkill = (skillId: string): void => { store.toggleModeratorSkill(skillId); setFocusedSeatRole('moderator'); triggerSeatBurst(['moderator']); };

  const toggleExpandInstructions = (personaId: string): void => {
    setExpandedIds((previous) => {
      const next = new Set(previous);
      if (next.has(personaId)) next.delete(personaId); else next.add(personaId);
      return next;
    });
  };

  const handleDeletePersona = async (persona: DiscussionPersonaItem): Promise<void> => {
    if (onDeletePersona === undefined) {
      return;
    }
    setDeletingId(persona.personaId);
    try {
      await onDeletePersona(persona.personaId);
      store.evictDeletedPersona(persona.personaId);
      onNotifyFeedback?.('success', `페르소나(${persona.personaId})를 삭제했습니다.`);
    } catch (error: unknown) {
      onNotifyFeedback?.(
        'error',
        error instanceof Error ? error.message : '페르소나 삭제에 실패했습니다.',
      );
    } finally {
      setDeletingId(null);
    }
  };

  const activeTriadPack = findPersona(triadPersonaId);

  const resolveSeatDisplayLabel = (role: TriadSeatRole): {
    readonly label: string;
    readonly isInjected: boolean;
  } => {
    const assignedId = seatPersonaIds[role];
    const assignedPersona = findPersona(assignedId);
    const triadDisplayLabel =
      assignedId === null &&
      activeTriadPack?.seats !== null &&
      activeTriadPack?.seats !== undefined &&
      activeTriadPack.seats[role].trim().length > 0
        ? activeTriadPack.displayName
        : null;
    const isInjected = assignedId !== null || triadDisplayLabel !== null;
    return {
      label: assignedPersona?.displayName ?? triadDisplayLabel ?? assignedId ?? '기본 역할 지침',
      isInjected,
    };
  };

  const injectedCount = (['a', 'moderator', 'b'] as const).reduce(
    (acc, role) => acc + (resolveSeatDisplayLabel(role).isInjected ? 1 : 0),
    0,
  );
  const hasAnyAssignment = injectedCount > 0 || moderatorSkillIds.length > 0;

  const signalFocusRole =
    hoveredSeatRole ?? (moderatorPlusOpen ? 'moderator' : null) ?? quickDrawerRole ?? focusedSeatRole;
  const leftBranchHot = signalFocusRole === 'a' || signalFocusRole === 'moderator';
  const rightBranchHot = signalFocusRole === 'b' || signalFocusRole === 'moderator';
  const peerBridgeHot = signalFocusRole === 'a' || signalFocusRole === 'b';

  const quickDrawerMeta = quickDrawerRole !== null ? SEAT_META_BY_ROLE[quickDrawerRole] : null;
  const compatibleForQuickDrawer =
    quickDrawerRole !== null ? singlePersonasForSeat(quickDrawerRole) : [];
  const compatibleForModerator = singlePersonasForSeat('moderator');
  const focusedSeatMeta = SEAT_META_BY_ROLE[focusedSeatRole];
  const primaryTriadPreset = triadPacks[0] ?? null;

  const renderSeatCard = (role: TriadSeatRole): ReactElement => {
    const seat = SEAT_META_BY_ROLE[role];
    const { label: displayPersonaLabel, isInjected } = resolveSeatDisplayLabel(role);
    const isModerator = role === 'moderator';
    const isDrawerOpen = quickDrawerRole === role || (isModerator && moderatorPlusOpen);
    const isFocused = focusedSeatRole === role;
    const burstCount = burstByRole[role];

    return (
      <div className={`relative w-full ${isModerator ? 'pt-3' : ''}`}>
        {/* Top-Center `+` Button on Moderator Card to Assign Skills + Moderator Persona Together */}
        {isModerator ? (
          <button
            type="button"
            data-testid="moderator-add-skill-btn"
            aria-expanded={moderatorPlusOpen}
            aria-label="중재자 스킬 및 페르소나 추가"
            title="중재자 스킬 및 페르소나 함께 부여 (+)"
            onClick={() => {
              setFocusedSeatRole('moderator');
              setQuickDrawerRole(null);
              setModeratorPlusOpen((prev) => !prev);
            }}
            className={`absolute top-0 left-1/2 z-20 inline-flex h-6 min-w-6 -translate-x-1/2 cursor-pointer items-center justify-center gap-1 rounded-full border-2 px-1.5 text-[11px] font-semibold shadow-xs transition-all duration-150 ${
              moderatorPlusOpen || moderatorSkillIds.length > 0
                ? 'border-[var(--debate-butter-accent)] bg-[var(--debate-butter-soft)] text-[var(--debate-butter-ink)] hover:brightness-95'
                : 'border-[var(--debate-butter-accent)] bg-[var(--card)] text-[var(--debate-butter-ink)] hover:bg-[var(--debate-butter-soft)]'
            }`}
          >
            <PlusIcon
              className={`size-3.5 shrink-0 transition-transform duration-150 ${
                moderatorPlusOpen ? 'rotate-45' : ''
              }`}
            />
            {moderatorSkillIds.length > 0 ? (
              <span
                data-testid="moderator-skill-count-badge"
                className="pr-0.5 font-mono leading-none tabular-nums"
              >
                스킬 {String(moderatorSkillIds.length)}
              </span>
            ) : null}
          </button>
        ) : null}

        {burstCount > 0 ? (
          <span
            key={`inject-wave-${role}-${String(burstCount)}`}
            aria-hidden="true"
            className={`triad-persona-inject-ring pointer-events-none absolute ${
              isModerator ? 'inset-x-0 top-3 bottom-0' : 'inset-0'
            } rounded-2xl border-2 ${seat.ringBorderClass}`}
          />
        ) : null}

        <motion.button
          type="button"
          data-testid={`triad-persona-circle-${role}`}
          data-selected={isDrawerOpen || isFocused ? 'true' : 'false'}
          data-injected={
            isInjected || (isModerator && moderatorSkillIds.length > 0) ? 'true' : 'false'
          }
          aria-expanded={quickDrawerRole === role}
          aria-label={`${seat.label} 페르소나 선택 (${displayPersonaLabel})`}
          {...(reduceMotion
            ? {}
            : {
                whileHover: { y: -1 },
                whileTap: { scale: 0.985 },
              })}
          transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
          onMouseEnter={() => {
            setHoveredSeatRole(role);
          }}
          onMouseLeave={() => {
            setHoveredSeatRole((prev) => (prev === role ? null : prev));
          }}
          onClick={() => {
            setFocusedSeatRole(role);
            setModeratorPlusOpen(false);
            setQuickDrawerRole((prev) => (prev === role ? null : role));
          }}
          className={`${seat.cardToneClass} relative flex w-full cursor-pointer flex-col gap-1.5 rounded-2xl border-2 px-3.5 py-3 text-left transition-all duration-150 ${
            isFocused ? 'ring-2 ring-[var(--link)]/25' : ''
          }`}
        >
          <div className="flex items-center justify-between gap-1.5">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold tracking-tight">
              <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${seat.dotClass}`} />
              <span>{seat.label}</span>
            </span>
            <ChevronDownIcon
              className={`size-3.5 shrink-0 opacity-70 transition-transform duration-150 ${
                quickDrawerRole === role ? 'rotate-180' : ''
              }`}
            />
          </div>

          <div
            data-testid={`triad-persona-circle-badge-${role}`}
            className={
              isInjected
                ? `inline-flex max-w-full w-fit items-center gap-1 rounded-lg px-2 py-0.5 text-xs font-semibold leading-snug ${seat.badgeClass}`
                : 'truncate text-xs font-medium text-[var(--muted-foreground)]'
            }
          >
            {isInjected ? <CheckIcon className="size-3 shrink-0" /> : null}
            <span className="truncate">{displayPersonaLabel}</span>
          </div>

          {isModerator && moderatorSkillIds.length > 0 ? (
            <div
              data-testid="moderator-equipped-skills"
              className="flex flex-wrap items-center gap-1 pt-0.5"
            >
              {moderatorSkillIds.slice(0, 2).map((sid) => (
                <span
                  key={sid}
                  className="inline-flex max-w-full items-center gap-1 truncate rounded-lg border border-[var(--debate-butter-border)] bg-[var(--card)]/85 px-1.5 py-0.5 font-mono text-[11px] font-medium text-[var(--debate-butter-ink)]"
                >
                  <SkillsLayersIcon className="size-3 shrink-0" />
                  <span className="truncate">${sid}</span>
                </span>
              ))}
              {moderatorSkillIds.length > 2 ? (
                <span className="rounded-lg bg-[var(--card)]/85 px-1.5 py-0.5 font-mono text-[11px] text-[var(--muted-foreground)] tabular-nums">
                  +{String(moderatorSkillIds.length - 2)}
                </span>
              ) : null}
            </div>
          ) : null}

          <div className="truncate text-[11px] text-[var(--muted-foreground)]">
            {seat.subtitle}
          </div>
        </motion.button>
      </div>
    );
  };

  return (
    <div
      data-testid="triad-persona-injection-stage"
      className="w-full overflow-hidden rounded-2xl border border-[var(--card-border)] bg-[var(--card)]"
    >
      {/* Unified Workbench Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--card-border)] bg-[var(--sidebar)] px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <ProfilesIcon className="size-4 shrink-0 text-[var(--foreground)]" />
          <h3 className="text-sm font-semibold text-[var(--foreground)]">
            토론 좌석 페르소나 워크벤치
          </h3>
          <span className="rounded-full border border-[var(--card-border)] bg-[var(--card)] px-2 py-0.5 font-mono text-[11px] font-medium text-[var(--muted-foreground)] tabular-nums">
            {String(injectedCount)}/3 좌석 적용됨
          </span>
          {moderatorSkillIds.length > 0 ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-[var(--debate-butter-soft)] px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--debate-butter-ink)] tabular-nums">
              <SkillsLayersIcon className="size-3 shrink-0" />
              <span>중재 스킬 {String(moderatorSkillIds.length)}개</span>
            </span>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {primaryTriadPreset !== null ? (
            <button
              type="button"
              data-testid="triad-quick-preset-btn"
              onClick={() => {
                handleSelectTriadPack(primaryTriadPreset);
              }}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[var(--link)]/35 bg-[var(--link-soft)] px-3 py-1 text-xs font-medium text-[var(--link)] transition-colors duration-150 hover:border-[var(--link)]/60"
            >
              <SwarmNodesIcon className="size-3.5 shrink-0" />
              <span>{primaryTriadPreset.displayName} 일괄 적용</span>
            </button>
          ) : null}

          {hasAnyAssignment ? (
            <button
              type="button"
              data-testid="triad-persona-reset-all-btn"
              onClick={() => {
                store.resetAll();
                triggerSeatBurst(['a', 'moderator', 'b']);
                setQuickDrawerRole(null);
                setModeratorPlusOpen(false);
              }}
              className="cursor-pointer rounded-full border border-[var(--border)] bg-[var(--card)] px-3 py-1 text-xs font-medium text-[var(--muted-foreground)] transition-colors duration-150 hover:bg-[var(--secondary)] hover:text-[var(--foreground)]"
            >
              전체 초기화
            </button>
          ) : null}

          {onRefreshPersonas !== undefined ? (
            <button
              type="button"
              data-testid="refresh-personas-btn"
              onClick={() => {
                onRefreshPersonas();
              }}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--card)] px-2.5 py-1 text-xs font-medium text-[var(--foreground)] transition-colors duration-150 hover:bg-[var(--secondary)]"
            >
              <RefreshIcon className="size-3.5 shrink-0" />
              <span>새로고침</span>
            </button>
          ) : null}
        </div>
      </div>

      {/* Cohesive 12-Column Split Body: Compact Triad (5 cols) + Persona Library (7 cols) */}
      <div className="grid grid-cols-1 divide-y divide-[var(--card-border)] lg:grid-cols-12 lg:divide-x lg:divide-y-0">
        {/* LEFT 5 COLS: Tightly Grouped Flow-Locked 3-Seat Triad + Precision Orthogonal Connectors */}
        <div className="triad-persona-stage-surface flex flex-col justify-center gap-3.5 p-5 lg:col-span-5">
          <div className="mx-auto flex w-full max-w-md flex-col">
            {/* Top Centered Moderator Card (with Top-Center + Button) */}
            <div className="mx-auto w-[62%]">{renderSeatCard('moderator')}</div>

            {/* Precision Orthogonal T-Bridge: Moderator (50%) <-> Participant A (22.5%) & Participant B (77.5%) */}
            <div aria-hidden="true" className="relative h-10 w-full select-none">
              <svg
                viewBox="0 0 1000 40"
                preserveAspectRatio="none"
                fill="none"
                className="h-full w-full"
              >
                <defs>
                  <linearGradient id={railGradId} x1="0%" y1="0%" x2="100%" y2="0%">
                    <stop offset="0%" stopColor="var(--debate-sage-accent)" />
                    <stop offset="50%" stopColor="var(--debate-butter-accent)" />
                    <stop offset="100%" stopColor="var(--debate-lavender-accent)" />
                  </linearGradient>
                </defs>

                <path
                  d="M 500 2 V 20 H 225 V 38"
                  stroke={leftBranchHot ? `url(#${railGradId})` : 'var(--debate-border)'}
                  strokeWidth={leftBranchHot ? '2' : '1.65'}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  vectorEffect="non-scaling-stroke"
                />
                <path
                  d="M 500 2 V 20 H 775 V 38"
                  stroke={rightBranchHot ? `url(#${railGradId})` : 'var(--debate-border)'}
                  strokeWidth={rightBranchHot ? '2' : '1.65'}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  vectorEffect="non-scaling-stroke"
                />

                <path
                  d="M 500 2 V 20 H 225 V 38"
                  pathLength={1}
                  stroke={`url(#${railGradId})`}
                  strokeWidth={leftBranchHot ? '2.6' : '2'}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  vectorEffect="non-scaling-stroke"
                  className={leftBranchHot ? 'debate-live-signal-fast' : 'debate-live-signal'}
                />
                <path
                  d="M 500 2 V 20 H 775 V 38"
                  pathLength={1}
                  stroke={`url(#${railGradId})`}
                  strokeWidth={rightBranchHot ? '2.6' : '2'}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  vectorEffect="non-scaling-stroke"
                  className={
                    rightBranchHot ? 'debate-live-signal-fast' : 'debate-live-signal-reverse'
                  }
                />
              </svg>

              <svg
                viewBox="0 0 12 12"
                fill="none"
                className="pointer-events-none absolute top-0 left-1/2 size-3 -translate-x-1/2 text-[var(--debate-butter-accent)]"
              >
                <path
                  d="M2.5 7.5 6 3.5l3.5 4"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              <span className="pointer-events-none absolute top-1/2 left-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border border-[var(--debate-butter-border)] bg-[var(--debate-butter-bg)]" />
              <svg
                viewBox="0 0 12 12"
                fill="none"
                className="pointer-events-none absolute bottom-0 left-[22.5%] size-3 -translate-x-1/2 text-[var(--debate-sage-accent)]"
              >
                <path
                  d="M2.5 4.5 6 8.5l3.5-4"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              <svg
                viewBox="0 0 12 12"
                fill="none"
                className="pointer-events-none absolute bottom-0 left-[77.5%] size-3 -translate-x-1/2 text-[var(--debate-lavender-accent)]"
              >
                <path
                  d="M2.5 4.5 6 8.5l3.5-4"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </div>

            {/* Bottom Tightly Paired Row: Participant A (45%) <-- Peer Bridge (10%) --> Participant B (45%) */}
            <div className="grid grid-cols-[45%_10%_45%] items-center">
              {renderSeatCard('a')}

              <div aria-hidden="true" className="relative flex h-8 w-full items-center select-none">
                <svg
                  viewBox="0 0 100 24"
                  preserveAspectRatio="none"
                  fill="none"
                  className="h-6 w-full"
                >
                  <defs>
                    <linearGradient id={peerGradId} x1="0%" y1="0%" x2="100%" y2="0%">
                      <stop offset="0%" stopColor="var(--debate-sage-accent)" />
                      <stop offset="100%" stopColor="var(--debate-lavender-accent)" />
                    </linearGradient>
                  </defs>
                  <path
                    d="M 6 12 H 94"
                    stroke={peerBridgeHot ? `url(#${peerGradId})` : 'var(--debate-border)'}
                    strokeWidth={peerBridgeHot ? '2' : '1.65'}
                    strokeLinecap="round"
                    vectorEffect="non-scaling-stroke"
                  />
                  <path
                    d="M 6 12 H 94"
                    pathLength={1}
                    stroke={`url(#${peerGradId})`}
                    strokeWidth={peerBridgeHot ? '2.6' : '2'}
                    strokeLinecap="round"
                    vectorEffect="non-scaling-stroke"
                    className={peerBridgeHot ? 'debate-live-signal-fast' : 'debate-live-signal'}
                  />
                </svg>

                <svg
                  viewBox="0 0 12 12"
                  fill="none"
                  className="pointer-events-none absolute top-1/2 left-0 size-2.5 -translate-y-1/2 text-[var(--debate-sage-accent)]"
                >
                  <path
                    d="M7.5 2.5 3.5 6l4 3.5"
                    stroke="currentColor"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
                <svg
                  viewBox="0 0 12 12"
                  fill="none"
                  className="pointer-events-none absolute top-1/2 right-0 size-2.5 -translate-y-1/2 text-[var(--debate-lavender-accent)]"
                >
                  <path
                    d="M4.5 2.5 8.5 6l-4 3.5"
                    stroke="currentColor"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </div>

              {renderSeatCard('b')}
            </div>

            {/* Moderator `+` Panel: Assign Moderator Persona + Skills ($SKILL.md) Together */}
            <AnimatePresence initial={false}>
              {moderatorPlusOpen ? (
                <motion.div
                  key="moderator-plus-panel"
                  role="region"
                  aria-label="중재자 스킬 및 페르소나 통합 부여"
                  data-testid="moderator-skill-picker-panel"
                  initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -4 }}
                  transition={{ duration: reduceMotion ? 0.1 : 0.18, ease: [0.16, 1, 0.3, 1] }}
                  className="mt-3.5 overflow-hidden rounded-xl border border-[var(--debate-butter-border)] bg-[var(--card)] shadow-xs"
                >
                  <div className="flex items-center justify-between gap-2 border-b border-[var(--card-border)] bg-[var(--sidebar)] px-3 py-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="rounded-full bg-[var(--debate-butter-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--debate-butter-ink)]">
                        중재자 +
                      </span>
                      <span className="truncate text-xs font-semibold text-[var(--foreground)]">
                        스킬 및 페르소나 함께 부여
                      </span>
                    </div>
                    <button
                      type="button"
                      aria-label="중재자 스킬 및 페르소나 창 닫기"
                      onClick={() => {
                        setModeratorPlusOpen(false);
                      }}
                      className="cursor-pointer rounded-lg p-1 text-[var(--muted-foreground)] transition-colors duration-150 hover:bg-[var(--secondary)] hover:text-[var(--foreground)]"
                    >
                      <CloseIcon className="size-3.5" />
                    </button>
                  </div>

                  <div className="space-y-3 p-3">
                    {/* 1. Moderator Persona Selection */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-[11px] font-semibold text-[var(--muted-foreground)]">
                        <span className="inline-flex items-center gap-1">
                          <ProfilesIcon className="size-3" />
                          <span>중재자 페르소나 선택</span>
                        </span>
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          data-testid="moderator-combo-persona-default"
                          aria-pressed={seatPersonaIds.moderator === null}
                          onClick={() => {
                            handleSelectSinglePersona('moderator', null);
                          }}
                          className={`inline-flex cursor-pointer items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors duration-150 ${
                            seatPersonaIds.moderator === null
                              ? 'border-[var(--link)] bg-[var(--link-soft)] font-semibold text-[var(--foreground)]'
                              : 'border-[var(--card-border)] bg-[var(--sidebar)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                          }`}
                        >
                          {seatPersonaIds.moderator === null ? (
                            <CheckIcon className="size-3 shrink-0 text-[var(--link)]" />
                          ) : null}
                          <span>기본 역할 지침</span>
                        </button>

                        {compatibleForModerator.map((persona) => {
                          const activePersona = seatPersonaIds.moderator === persona.personaId;
                          return (
                            <button
                              key={persona.personaId}
                              type="button"
                              data-testid={`moderator-combo-persona-${persona.personaId}`}
                              aria-pressed={activePersona}
                              title={persona.description}
                              onClick={() => {
                                handleSelectSinglePersona(
                                  'moderator',
                                  activePersona ? null : persona.personaId,
                                );
                              }}
                              className={`inline-flex cursor-pointer items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors duration-150 ${
                                activePersona
                                  ? 'border-[var(--link)] bg-[var(--link-soft)] font-semibold text-[var(--foreground)]'
                                  : 'border-[var(--card-border)] bg-[var(--sidebar)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                              }`}
                            >
                              {activePersona ? (
                                <CheckIcon className="size-3 shrink-0 text-[var(--link)]" />
                              ) : null}
                              <span>{persona.displayName}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* 2. Moderator Skills ($SKILL.md) Selection */}
                    <div className="space-y-1.5 border-t border-[var(--card-border)] pt-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--muted-foreground)]">
                          <SkillsLayersIcon className="size-3" />
                          <span>중재자 스킬 추가 ($SKILL.md)</span>
                        </span>
                        <span className="font-mono text-[11px] text-[var(--muted-foreground)] tabular-nums">
                          {String(moderatorSkillIds.length)}개 선택됨
                        </span>
                      </div>

                      <div className="relative">
                        <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-[var(--muted-foreground)]" />
                        <input
                          type="search"
                          data-testid="moderator-skill-search-input"
                          value={skillQuery}
                          onChange={(event) => {
                            setSkillQuery(event.target.value);
                          }}
                          placeholder="중재자 스킬 검색..."
                          aria-label="중재자 스킬 검색"
                          className="w-full rounded-xl border border-[var(--border)] bg-[var(--sidebar)] py-1.5 pr-2.5 pl-8 text-xs text-[var(--foreground)] placeholder-[var(--placeholder)] focus:border-[var(--link)] focus:outline-none"
                        />
                      </div>

                      <div className="codex-scroll max-h-44 space-y-1 overflow-y-auto pt-0.5">
                        {filteredSkillsCatalog.length === 0 ? (
                          <div className="py-3 text-center text-xs text-[var(--muted-foreground)]">
                            일치하는 스킬이 없습니다.
                          </div>
                        ) : (
                          filteredSkillsCatalog.map((skill) => {
                            const isAttached = moderatorSkillIds.includes(skill.id);
                            const isRecommended = skill.id === RECOMMENDED_MODERATOR_SKILL_ID;
                            return (
                              <button
                                key={skill.id}
                                type="button"
                                data-testid={`moderator-skill-option-${skill.id}`}
                                aria-pressed={isAttached}
                                onClick={() => {
                                  handleToggleModeratorSkill(skill.id);
                                }}
                                className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-left transition-colors duration-150 ${
                                  isAttached
                                    ? 'border-[var(--link)] bg-[var(--link-soft)]/50'
                                    : 'border-transparent hover:bg-[var(--sidebar)]'
                                }`}
                              >
                                <div className="min-w-0 space-y-0.5">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="truncate font-mono text-xs font-semibold text-[var(--foreground)]">
                                      ${skill.id}
                                    </span>
                                    {isRecommended ? (
                                      <span className="rounded-full bg-[var(--debate-butter-soft)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--debate-butter-ink)]">
                                        중재 추천
                                      </span>
                                    ) : null}
                                  </div>
                                  <div className="line-clamp-1 text-[11px] text-[var(--muted-foreground)]">
                                    {skill.description.length > 0 ? skill.description : skill.name}
                                  </div>
                                </div>
                                {isAttached ? (
                                  <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-semibold text-[var(--link)]">
                                    <CheckIcon className="size-3.5" />
                                    <span>부여됨</span>
                                  </span>
                                ) : (
                                  <span className="shrink-0 text-[11px] font-medium text-[var(--muted-foreground)]">
                                    추가
                                  </span>
                                )}
                              </button>
                            );
                          })
                        )}
                      </div>
                    </div>
                  </div>
                </motion.div>
              ) : null}
            </AnimatePresence>

            {/* Attached Quick-Swap Selector Panel when a Seat Card is Clicked */}
            <AnimatePresence initial={false}>
              {quickDrawerRole !== null && quickDrawerMeta !== null ? (
                <motion.div
                  key={quickDrawerRole}
                  role="region"
                  aria-label={`${quickDrawerMeta.label} 페르소나 주입 목록`}
                  data-testid="triad-persona-selector-panel"
                  initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -4 }}
                  transition={{ duration: reduceMotion ? 0.1 : 0.18, ease: [0.16, 1, 0.3, 1] }}
                  className="mt-3.5 overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--card)] shadow-xs"
                >
                  <div className="flex items-center justify-between gap-2 border-b border-[var(--card-border)] bg-[var(--sidebar)] px-3 py-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${quickDrawerMeta.badgeClass}`}
                      >
                        {quickDrawerMeta.label}
                      </span>
                      <span className="truncate text-xs font-semibold text-[var(--foreground)]">
                        빠른 페르소나 선택
                      </span>
                    </div>
                    <button
                      type="button"
                      aria-label="페르소나 선택 목록 닫기"
                      onClick={() => {
                        setQuickDrawerRole(null);
                      }}
                      className="cursor-pointer rounded-lg p-1 text-[var(--muted-foreground)] transition-colors duration-150 hover:bg-[var(--secondary)] hover:text-[var(--foreground)]"
                    >
                      <CloseIcon className="size-3.5" />
                    </button>
                  </div>

                  <div className="codex-scroll max-h-48 space-y-1 overflow-y-auto p-2">
                    <button
                      type="button"
                      data-testid="triad-inject-option-default"
                      aria-pressed={seatPersonaIds[quickDrawerRole] === null}
                      onClick={() => {
                        handleSelectSinglePersona(quickDrawerRole, null);
                      }}
                      className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-left transition-colors duration-150 ${
                        seatPersonaIds[quickDrawerRole] === null
                          ? 'border-[var(--link)] bg-[var(--secondary)]'
                          : 'border-transparent hover:bg-[var(--sidebar)]'
                      }`}
                    >
                      <span className="truncate text-xs font-medium text-[var(--foreground)]">
                        기본 역할 지침 (페르소나 미주입)
                      </span>
                      {seatPersonaIds[quickDrawerRole] === null ? (
                        <CheckIcon className="size-3.5 shrink-0 text-[var(--link)]" />
                      ) : null}
                    </button>

                    {compatibleForQuickDrawer.map((persona) => {
                      const isEquipped = seatPersonaIds[quickDrawerRole] === persona.personaId;
                      return (
                        <button
                          key={persona.personaId}
                          type="button"
                          data-testid={`triad-inject-option-${persona.personaId}`}
                          aria-pressed={isEquipped}
                          onClick={() => {
                            handleSelectSinglePersona(quickDrawerRole, persona.personaId);
                          }}
                          className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-left transition-colors duration-150 ${
                            isEquipped
                              ? 'border-[var(--link)] bg-[var(--secondary)]'
                              : 'border-transparent hover:bg-[var(--sidebar)]'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="truncate text-xs font-semibold text-[var(--foreground)]">
                              {persona.displayName}
                            </div>
                            <div className="truncate text-[11px] text-[var(--muted-foreground)]">
                              {persona.description}
                            </div>
                          </div>
                          {isEquipped ? (
                            <CheckIcon className="size-3.5 shrink-0 text-[var(--link)]" />
                          ) : (
                            <span className="shrink-0 text-[11px] font-medium text-[var(--link)]">
                              주입
                            </span>
                          )}
                        </button>
                      );
                    })}

                    {triadPacks.length > 0 ? (
                      <div className="space-y-1 border-t border-[var(--card-border)] pt-1.5">
                        {triadPacks.map((triad) => {
                          const activeTriad = triadPersonaId === triad.personaId;
                          return (
                            <button
                              key={triad.personaId}
                              type="button"
                              data-testid={`triad-inject-pack-${triad.personaId}`}
                              aria-pressed={activeTriad}
                              onClick={() => {
                                handleSelectTriadPack(triad);
                              }}
                              className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-left transition-colors duration-150 ${
                                activeTriad
                                  ? 'border-[var(--link)] bg-[var(--link-soft)]/55'
                                  : 'border-transparent hover:bg-[var(--sidebar)]'
                              }`}
                            >
                              <span className="truncate text-xs font-semibold text-[var(--foreground)]">
                                {triad.displayName}
                              </span>
                              <span className="shrink-0 rounded-full bg-[var(--link-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--link)]">
                                3인 세트
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    ) : null}
                  </div>
                </motion.div>
              ) : null}
            </AnimatePresence>
          </div>

          <p className="text-center text-[11px] text-[var(--muted-foreground)]">
            중재자 상단 + 버튼으로 스킬·페르소나를 함께 부여하거나, 좌석·우측 목록에서 원클릭 주입하세요.
          </p>
        </div>

        {/* RIGHT 7 COLS: Contextual One-Click Persona Library */}
        <div className="flex flex-col bg-[var(--card)] lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--card-border)] bg-[var(--sidebar)]/60 px-4 py-2.5">
            <div className="text-xs font-semibold text-[var(--foreground)]">
              <span className="text-[var(--link)]">{focusedSeatMeta.label}</span>
              <span> 주입 라이브러리</span>
              <span className="ml-1.5 font-mono text-[11px] font-normal text-[var(--muted-foreground)]">
                ({String(personas.length)})
              </span>
            </div>

            <div
              role="tablist"
              aria-label="주입 대상 좌석 선택"
              className="inline-flex items-center gap-0.5 rounded-xl border border-[var(--card-border)] bg-[var(--card)] p-0.5"
            >
              {SEAT_TAB_ORDER.map((seat) => {
                const active = focusedSeatRole === seat.role;
                return (
                  <button
                    key={seat.role}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    data-testid={`library-seat-tab-${seat.role}`}
                    onClick={() => {
                      setFocusedSeatRole(seat.role);
                    }}
                    className={`cursor-pointer rounded-lg px-2.5 py-0.5 text-[11px] font-medium transition-colors duration-150 ${
                      active
                        ? 'bg-[var(--secondary)] font-semibold text-[var(--foreground)]'
                        : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                    }`}
                  >
                    {seat.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="border-b border-[var(--card-border)] bg-[var(--card)] px-4 py-2">
            <PersonaCategoryFilterBar personas={personas} selectedCategory={selectedCategory} onSelectCategory={setSelectedCategory} />
          </div>
          {personas.length === 0 ? (
            <div
              data-testid="discussion-personas-empty"
              className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center text-xs text-[var(--muted-foreground)]"
            >
              <span>등록된 토론 페르소나를 불러오는 중이거나 목록이 비어 있습니다.</span>
              {onRefreshPersonas !== undefined ? (
                <button
                  type="button"
                  onClick={() => {
                    onRefreshPersonas();
                  }}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--sidebar)] px-3 py-1.5 text-xs font-medium text-[var(--foreground)] hover:bg-[var(--secondary)]"
                >
                  <RefreshIcon className="size-3.5" />
                  <span>페르소나 목록 불러오기</span>
                </button>
              ) : null}
            </div>
          ) : (
            <div
              data-testid="discussion-personas-list"
              className="codex-scroll max-h-80 divide-y divide-[var(--card-border)] overflow-y-auto"
            >
              {visibleLibraryPersonas.map((persona) => {
                const scopeMeta = PERSONA_ROLE_SCOPE_META[persona.roleScope];
                const isExpanded = expandedIds.has(persona.personaId);
                const isDeleting = deletingId === persona.personaId;

                const targetSingleRole: TriadSeatRole =
                  persona.roleScope === 'a' ||
                  persona.roleScope === 'b' ||
                  persona.roleScope === 'moderator'
                    ? persona.roleScope
                    : focusedSeatRole;

                const isEquipped =
                  persona.roleScope === 'triad'
                    ? triadPersonaId === persona.personaId
                    : seatPersonaIds[targetSingleRole] === persona.personaId;

                const injectButtonLabel =
                  persona.roleScope === 'triad'
                    ? isEquipped
                      ? '세트 적용됨'
                      : '3인 세트 적용'
                    : isEquipped
                      ? '적용됨'
                      : persona.roleScope === 'any'
                        ? `${focusedSeatMeta.shortLabel} 주입`
                        : `${scopeMeta.label} 주입`;

                return (
                  <div
                    key={persona.personaId}
                    data-testid={`discussion-persona-item-${persona.personaId}`}
                    className={`space-y-2 px-4 py-3 transition-colors duration-150 ${
                      isEquipped ? 'bg-[var(--link-soft)]/30' : 'hover:bg-[var(--sidebar)]/50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-semibold text-[var(--foreground)]">
                            {persona.displayName}
                          </span>
                          <span className="rounded-lg bg-[var(--secondary)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--muted-foreground)]">
                            {persona.personaId}
                          </span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${scopeMeta.badgeClass}`}
                          >
                            {scopeMeta.label}
                          </span>
                          <PersonaCategoryBadges categories={persona.categories} />
                          <span
                            className={
                              persona.builtIn
                                ? 'rounded-full border border-[var(--card-border)] bg-[var(--sidebar)] px-2 py-0.5 text-[11px] text-[var(--muted-foreground)]'
                                : 'rounded-full bg-[var(--success-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--success)]'
                            }
                          >
                            {persona.builtIn ? '기본 내장' : '사용자 .toml'}
                          </span>
                        </div>
                        <p className="text-[11px] leading-snug text-[var(--muted-foreground)]">
                          {persona.description}
                        </p>
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          data-testid={`toggle-persona-instructions-${persona.personaId}`}
                          aria-expanded={isExpanded}
                          onClick={() => {
                            toggleExpandInstructions(persona.personaId);
                          }}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-[var(--card-border)] bg-[var(--card)] px-2.5 py-1 text-[11px] font-medium text-[var(--muted-foreground)] transition-colors duration-150 hover:bg-[var(--secondary)] hover:text-[var(--foreground)]"
                        >
                          {isExpanded ? (
                            <ChevronDownIcon className="size-3" />
                          ) : (
                            <ChevronRightIcon className="size-3" />
                          )}
                          <span>{isExpanded ? '지침 접기' : '지침 미리보기'}</span>
                        </button>

                        {!persona.builtIn && onDeletePersona !== undefined ? (
                          <button
                            type="button"
                            data-testid={`delete-persona-${persona.personaId}`}
                            aria-label={`${persona.displayName} 페르소나 삭제`}
                            disabled={isDeleting}
                            onClick={() => {
                              void handleDeletePersona(persona);
                            }}
                            className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-[var(--error)]/30 bg-[var(--error-soft)] px-2.5 py-1 text-[11px] font-medium text-[var(--error)] transition-opacity duration-150 hover:opacity-90 disabled:opacity-50"
                          >
                            <TrashIcon className="size-3" />
                            <span>{isDeleting ? '삭제 중...' : '삭제'}</span>
                          </button>
                        ) : null}

                        <button
                          type="button"
                          data-testid={`library-inject-persona-${persona.personaId}`}
                          aria-pressed={isEquipped}
                          onClick={() => {
                            if (persona.roleScope === 'triad') {
                              handleSelectTriadPack(persona);
                            } else {
                              handleSelectSinglePersona(
                                targetSingleRole,
                                isEquipped ? null : persona.personaId,
                              );
                            }
                          }}
                          className={`inline-flex cursor-pointer items-center gap-1 rounded-xl border px-2.5 py-1 text-[11px] font-semibold transition-colors duration-150 ${
                            isEquipped
                              ? 'border-[var(--link)] bg-[var(--link)] text-[var(--primary-foreground)]'
                              : 'border-[var(--border)] bg-[var(--card)] text-[var(--foreground)] hover:border-[var(--link)]/55 hover:text-[var(--link)]'
                          }`}
                        >
                          {isEquipped ? <CheckIcon className="size-3 shrink-0" /> : null}
                          <span>{injectButtonLabel}</span>
                        </button>
                      </div>
                    </div>

                    {persona.seats !== null ? (
                      <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px] text-[var(--muted-foreground)]">
                        <span className="rounded-lg border border-[var(--card-border)] bg-[var(--sidebar)] px-2 py-0.5">
                          A: {persona.seats.a}
                        </span>
                        <span className="rounded-lg border border-[var(--card-border)] bg-[var(--sidebar)] px-2 py-0.5">
                          중재자: {persona.seats.moderator}
                        </span>
                        <span className="rounded-lg border border-[var(--card-border)] bg-[var(--sidebar)] px-2 py-0.5">
                          B: {persona.seats.b}
                        </span>
                      </div>
                    ) : null}

                    {isExpanded ? (
                      <pre
                        data-testid={`persona-instructions-preview-${persona.personaId}`}
                        className="rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)] p-3 font-mono text-[11px] leading-relaxed whitespace-pre-wrap break-words text-[var(--foreground)]"
                      >
                        {persona.instructions.trim().length > 0
                          ? persona.instructions
                          : persona.seats !== null
                            ? `3인 세트 매핑: A(${persona.seats.a}), 중재자(${persona.seats.moderator}), B(${persona.seats.b})`
                            : '지침 본문이 비어 있습니다.'}
                      </pre>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Integrated Bottom Slot (.toml Quick-Import & Collapsible Editor — attached with zero gap!) */}
      {bottomSlot !== undefined ? (
        <div className="border-t border-[var(--card-border)]">{bottomSlot}</div>
      ) : null}
    </div>
  );
}
