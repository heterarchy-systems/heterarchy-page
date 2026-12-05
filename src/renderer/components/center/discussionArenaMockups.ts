import type { TFunction } from 'i18next';
import type { DiscussionAppliedPersonas, DiscussionMultipartySessionFields } from '../../api/types';
import { extractUiMockupsFromMarkdown } from '../common/uiMockupUtils';
import type { DiscussionArenaMockupEntry } from './DiscussionMockupCompareModal';
import {
  buildTurnEditorialMeta,
  type DiscussionTurnEditorialMeta,
} from './discussionArenaPresentation';
import type { DiscussionStepSpec, DiscussionTurn } from './runDiscussion';

export function collectDiscussionArenaMockups(input: {
  readonly allTurnMetas: readonly {
    readonly turn: DiscussionTurn;
    readonly meta: DiscussionTurnEditorialMeta;
  }[];
  readonly conclusion: DiscussionTurn | undefined;
  readonly steps: readonly DiscussionStepSpec[];
  readonly multiparty?: DiscussionMultipartySessionFields | undefined;
  readonly appliedPersonas?: DiscussionAppliedPersonas | undefined;
  readonly t: TFunction;
}): readonly DiscussionArenaMockupEntry[] {
  const entries: DiscussionArenaMockupEntry[] = [];
  const seenTurnSeqs = new Set<number>();
  const conclusionSeq = input.conclusion?.turnSeq;

  const pushTurnMockups = (
    turn: DiscussionTurn,
    meta: DiscussionTurnEditorialMeta,
    isConclusion: boolean,
  ): void => {
    const mockups =
      meta.mockups.length > 0
        ? meta.mockups
        : extractUiMockupsFromMarkdown(meta.cleanFullText, `turn-${String(meta.turnSeq)}`);
    if (mockups.length === 0) {
      return;
    }
    const speakerKey = turn.participantId ?? turn.role;
    for (const mockup of mockups) {
      entries.push({
        id: `arena-mockup-${String(meta.turnSeq)}-${String(mockup.index)}`,
        turnSeq: meta.turnSeq,
        roundIndex: meta.roundIndex,
        speakerName: meta.speakerName,
        speakerKey,
        tagLabel: meta.roleTag,
        isConclusion,
        mockup,
      });
    }
  };

  for (const { turn, meta } of input.allTurnMetas) {
    seenTurnSeqs.add(meta.turnSeq);
    const isConclusion =
      input.conclusion !== undefined &&
      ((conclusionSeq !== undefined && meta.turnSeq === conclusionSeq) || turn === input.conclusion);
    pushTurnMockups(turn, meta, isConclusion);
  }

  if (input.conclusion !== undefined) {
    const fallbackSeq = input.conclusion.turnSeq ?? input.allTurnMetas.length + 1;
    if (!seenTurnSeqs.has(fallbackSeq)) {
      const conclusionMeta = buildTurnEditorialMeta({
        turn: input.conclusion,
        fallbackTurnSeq: fallbackSeq,
        steps: input.steps,
        multiparty: input.multiparty,
        appliedPersonas: input.appliedPersonas,
        t: input.t,
      });
      pushTurnMockups(input.conclusion, conclusionMeta, true);
    }
  }

  return entries;
}
