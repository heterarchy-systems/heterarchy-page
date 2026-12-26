import {
  enumOf,
  expectNonEmptyString,
  expectString,
  hasOwnField,
  optionalNullableField,
  WireDecodeError,
} from '../../shared/decode';
import {
  decodeDeliberationFields,
  decodeFailureAndAttributionFields,
} from './discussionMultipartyDeliberationDecoders';
import {
  decodeOptionalDiscussionContextPreset,
  decodeOptionalDiscussionHarnessContextBudgets,
  decodeSpecAndBudgetFields,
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
    ? optionalNullableField(rec, 'participantId', path, expectString)
    : undefined;
  const phaseId = hasOwnField(rec, 'phaseId')
    ? optionalNullableField(rec, 'phaseId', path, expectString)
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
  const kind = optionalNullableField(rec, 'kind', path, enumOf(INTERVENTION_KINDS));
  const lifecycle = optionalNullableField(rec, 'lifecycle', path, enumOf(INTERVENTION_LIFECYCLES));
  const expectedBoundary = optionalNullableField(rec, 'expectedBoundary', path, decodeNonBlankString);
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
