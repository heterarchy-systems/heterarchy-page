import { SLOT_ROLE_BADGE_META } from '../../../config/slotRosterRules';
import type { WaveRoleKind } from '../waveDagProjection';

export const SIX_ROLE_ORDER: readonly WaveRoleKind[] = [
  'RESEARCHER',
  'COORDINATOR',
  'WORKER',
  'REVIEWER',
  'VERIFIER',
  'SYNTHESIZER',
];

export interface RoleTaxonomyEntry {
  readonly role: WaveRoleKind;
  readonly isNew: boolean;
  readonly badgeClass: string;
  readonly shortTag: string;
}

export const ROLE_TAXONOMY_META: Readonly<Record<WaveRoleKind, RoleTaxonomyEntry>> = {
  RESEARCHER: {
    role: 'RESEARCHER',
    isNew: true,
    badgeClass: SLOT_ROLE_BADGE_META.RESEARCHER.badgeClass,
    shortTag: SLOT_ROLE_BADGE_META.RESEARCHER.shortTag,
  },
  COORDINATOR: {
    role: 'COORDINATOR',
    isNew: false,
    badgeClass: SLOT_ROLE_BADGE_META.COORDINATOR.badgeClass,
    shortTag: SLOT_ROLE_BADGE_META.COORDINATOR.shortTag,
  },
  WORKER: {
    role: 'WORKER',
    isNew: false,
    badgeClass: SLOT_ROLE_BADGE_META.WORKER.badgeClass,
    shortTag: SLOT_ROLE_BADGE_META.WORKER.shortTag,
  },
  REVIEWER: {
    role: 'REVIEWER',
    isNew: true,
    badgeClass: SLOT_ROLE_BADGE_META.REVIEWER.badgeClass,
    shortTag: SLOT_ROLE_BADGE_META.REVIEWER.shortTag,
  },
  VERIFIER: {
    role: 'VERIFIER',
    isNew: false,
    badgeClass: SLOT_ROLE_BADGE_META.VERIFIER.badgeClass,
    shortTag: SLOT_ROLE_BADGE_META.VERIFIER.shortTag,
  },
  SYNTHESIZER: {
    role: 'SYNTHESIZER',
    isNew: true,
    badgeClass: SLOT_ROLE_BADGE_META.SYNTHESIZER.badgeClass,
    shortTag: SLOT_ROLE_BADGE_META.SYNTHESIZER.shortTag,
  },
};
