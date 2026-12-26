import {
  WireDecodeError,
  expectEnum,
  expectNonEmptyString,
  expectString,
  hasOwnField,
} from '../../shared/decode';
import {
  decodeDeliberationFields,
  decodeFailureAndAttributionFields,
} from './discussionMultipartyDeliberationDecoders';
import {
  decodeOptionalDiscussionContextPreset,
  decodeOptionalDiscussionHarnessContextBudgets,
  decodeSpecAndBudgetFields,
  readNullable,
} from './discussionMultipartySpecDecoders';
import type {
  DiscussionInterventionKind,
  DiscussionInterventionLifecycle,
  DiscussionMultipartySessionFields,
} from './discussionMultipartyTypes';

export {
  decodeOptionalDiscussionContextPreset,
  decodeOptionalDiscussionHarnessContextBudgets,
};

const INTERVENTION_KINDS = [
  'general',
  'premise_override',
] as const satisfies readonly DiscussionInterventionKind[];
const INTERVENTION_LIFECYCLES = [
  'accepted',
  'applied',
  'reviewed',
] as const satisfies readonly DiscussionInterventionLifecycle[];

function decodeNonBlankString(value: unknown, path: string): string {
  const str = expectNonEmptyString(value, path);
  if (str.trim().length === 0) {
    throw new WireDecodeError(path, 'expected non-blank string');
  }
  return str;
}

export function decodeDiscussionActiveStepMultipartyFields(
  rec: Record<string, unknown>,
  path: string,
): { readonly participantId?: string | null | undefined; readonly phaseId?: string | null | undefined } {
  const participantId = hasOwnField(rec, 'participantId')
    ? readNullable(rec, 'participantId', path, expectString)
    : undefined;
  const phaseId = hasOwnField(rec, 'phaseId')
    ? readNullable(rec, 'phaseId', path, expectString)
    : undefined;
  return {
    ...(participantId !== undefined ? { participantId } : {}),
    ...(phaseId !== undefined ? { phaseId } : {}),
  };
}

export function decodeDiscussionInterventionReceiptMultipartyFields(
  rec: Record<string, unknown>,
  path: string,
): {
  readonly kind: DiscussionInterventionKind | null;
  readonly lifecycle: DiscussionInterventionLifecycle | null;
  readonly expectedBoundary: string | null;
} {
  const kind = readNullable(rec, 'kind', path, (v, p) => expectEnum(v, p, INTERVENTION_KINDS));
  const lifecycle = readNullable(rec, 'lifecycle', path, (v, p) =>
    expectEnum(v, p, INTERVENTION_LIFECYCLES),
  );
  const expectedBoundary = readNullable(rec, 'expectedBoundary', path, decodeNonBlankString);
  return { kind, lifecycle, expectedBoundary };
}

export function decodeDiscussionMultipartySessionFields(
  rec: Record<string, unknown>,
  path: string,
): DiscussionMultipartySessionFields {
  return {
    ...decodeSpecAndBudgetFields(rec, path),
    ...decodeDeliberationFields(rec, path),
    ...decodeFailureAndAttributionFields(rec, path),
  };
}
