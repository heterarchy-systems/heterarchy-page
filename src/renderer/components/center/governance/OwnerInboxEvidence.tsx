import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { TW_BTN_SECONDARY, TW_SUB_CARD } from '../../../styles/twTokens';
import type { ParticipantNamer } from '../missions/missionPeople';
import { OrchestratorSelectionDetail } from './OrchestratorSelectionDetail';
import { SelectionDetail } from './SelectionDetail';
import { VoteRecord } from './VoteRecord';
import { recallVoteModel } from './recallVoteModel';
import {
  evidenceRequestKey,
  type InboxEvidenceRequest,
  type LoadedInboxEvidence,
} from './useInboxEvidenceLoader';

export function OwnerInboxEvidencePanel(props: {
  readonly openRequest: InboxEvidenceRequest | null;
  readonly loading: boolean;
  readonly error: boolean;
  readonly loaded: LoadedInboxEvidence | null;
  readonly nameOf: ParticipantNamer;
  readonly nowMs: number;
  readonly onRetry: (request: InboxEvidenceRequest) => void;
  readonly onClose: () => void;
}): ReactElement | null {
  const { t } = useTranslation();
  const { openRequest, loading, error, loaded, nameOf, nowMs } = props;
  if (openRequest === null) return null;
  const activeKey = evidenceRequestKey(openRequest);
  const matching = loaded !== null && loaded.key === activeKey ? loaded : null;

  return (
    <div data-testid="inbox-evidence-drawer" className={`${TW_SUB_CARD} p-4 space-y-3`}>
      {loading ? (
        <p className="text-xs text-[var(--muted-foreground)]">{t('inbox.item.loadingEvidence')}</p>
      ) : null}
      {error && matching === null ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p role="alert" className="text-xs text-[var(--error)]">{t('inbox.item.evidenceFailed')}</p>
          <button type="button" onClick={() => { props.onRetry(openRequest); }} className={TW_BTN_SECONDARY}>
            {t('common.retry')}
          </button>
        </div>
      ) : null}
      {matching?.kind === 'motion' ? (
        <div className="space-y-3">
          <VoteRecord {...recallVoteModel(t, matching.motion, nameOf)} followUps={[]} nowMs={nowMs} />
          <button type="button" onClick={props.onClose} className={TW_BTN_SECONDARY}>{t('organizationGovernance.view.back')}</button>
        </div>
      ) : null}
      {matching?.kind === 'teamSelection' ? (
        <SelectionDetail view={{ selection: matching.selection, policy: null, nameOf }} onBack={props.onClose} />
      ) : null}
      {matching?.kind === 'orchestratorSelection' ? (
        <OrchestratorSelectionDetail selection={matching.selection} policy={null} failedRounds={null} nameOf={nameOf} onBack={props.onClose} />
      ) : null}
    </div>
  );
}
