import { useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type {
  CandidateEvidenceKind,
  CandidateResponse,
  EffectiveCandidateResponse,
  MissionCandidate,
} from '../../../api/organizationMissionTypes';
import { MISSION_TEXT_MAX_BYTES, isBoundedText } from '../../../api/organizationMissionWire';
import { TW_BTN_PRIMARY, TW_BTN_SECONDARY, TW_CARD, TW_FIELD_LABEL, TW_INPUT_COMPACT, TW_SUB_CARD } from '../../../styles/twTokens';
import { PlusIcon } from '../../icons/MonolineIcons';
import { formatDateTime } from '../organizationLedgerUi';
import { MissionActionFeedback } from './MissionActionFeedback';
import type { StartedMissionView } from './missionView';
import { useMissionAction } from './useMissionAction';
import { MISSION_TEXTAREA } from './missionStyles';

const RESPONSE_KEYS = {
  ACCEPTED: 'organizationMission.candidates.responseAccepted',
  DECLINED: 'organizationMission.candidates.responseDeclined',
  UNAVAILABLE: 'organizationMission.candidates.responseUnavailable',
  NO_RESPONSE: 'organizationMission.candidates.responseNone',
} as const satisfies Record<EffectiveCandidateResponse, string>;

const EVIDENCE_KEYS = {
  SUBSTANTIVE_WORK: 'organizationMission.candidates.evidenceSubstantive',
  QUALIFICATION: 'organizationMission.candidates.evidenceQualification',
} as const satisfies Record<CandidateEvidenceKind, string>;

const RESPONSES: readonly CandidateResponse[] = ['ACCEPTED', 'DECLINED', 'UNAVAILABLE'];
const EVIDENCE_KINDS: readonly CandidateEvidenceKind[] = ['SUBSTANTIVE_WORK', 'QUALIFICATION'];

function ResponseForm({ candidate, view }: { readonly candidate: MissionCandidate; readonly view: StartedMissionView }): ReactElement {
  const { t } = useTranslation();
  const [response, setResponse] = useState<CandidateResponse>(candidate.recordedResponse ?? 'ACCEPTED');
  const action = useMissionAction();
  const name = view.nameOf(candidate.participationId, candidate.profileId);
  return (
    <form
      className="flex flex-wrap items-end gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        action.run(() => view.actions.recordCandidateResponse(candidate.participationId, response));
      }}
    >
      <label className="block space-y-1">
        <span className={TW_FIELD_LABEL}>{t('organizationMission.candidates.responseLabel', { name })}</span>
        <select
          value={response}
          onChange={(event) => {
            setResponse(RESPONSES.find((item) => item === event.target.value) ?? 'ACCEPTED');
          }}
          className={TW_INPUT_COMPACT}
        >
          {RESPONSES.map((item) => <option key={item} value={item}>{t(RESPONSE_KEYS[item])}</option>)}
        </select>
      </label>
      <button type="submit" disabled={action.busy} className={TW_BTN_SECONDARY}>{t('organizationMission.candidates.recordResponse')}</button>
      <div className="basis-full"><MissionActionFeedback state={action} /></div>
    </form>
  );
}

function EvidenceForm(props: { readonly candidate: MissionCandidate; readonly view: StartedMissionView; readonly onClose: () => void }): ReactElement {
  const { t } = useTranslation();
  const { candidate, view } = props;
  const [kind, setKind] = useState<CandidateEvidenceKind>('SUBSTANTIVE_WORK');
  const [summary, setSummary] = useState('');
  const [submissionId, setSubmissionId] = useState('');
  const action = useMissionAction();
  const valid = isBoundedText(summary, MISSION_TEXT_MAX_BYTES);
  const ownSubmissions = view.plan.obligations
    .filter((obligation) => obligation.assigneeParticipationId === candidate.participationId)
    .flatMap((obligation) => obligation.submissions);
  return (
    <form
      aria-label={t('organizationMission.candidates.addEvidence')}
      className={`${TW_SUB_CARD} p-3 space-y-2`}
      onSubmit={(event) => {
        event.preventDefault();
        if (!valid) return;
        const input = { kind, summary, submissionId: submissionId.length > 0 ? submissionId : null, dagRunId: null };
        action.run(() => view.actions.recordCandidateEvidence(candidate.participationId, input), props.onClose);
      }}
    >
      <div className="grid grid-cols-2 gap-2">
        <label className="block space-y-1">
          <span className={TW_FIELD_LABEL}>{t('organizationMission.candidates.evidenceKind')}</span>
          <select value={kind} onChange={(event) => { setKind(EVIDENCE_KINDS.find((item) => item === event.target.value) ?? 'SUBSTANTIVE_WORK'); }} className={TW_INPUT_COMPACT}>
            {EVIDENCE_KINDS.map((item) => <option key={item} value={item}>{t(EVIDENCE_KEYS[item])}</option>)}
          </select>
        </label>
        <label className="block space-y-1">
          <span className={TW_FIELD_LABEL}>{t('organizationMission.candidates.evidenceCite')}</span>
          <select value={submissionId} onChange={(event) => { setSubmissionId(event.target.value); }} className={TW_INPUT_COMPACT}>
            <option value="">{t('organizationMission.candidates.noCite')}</option>
            {ownSubmissions.map((submission) => (
              <option key={submission.submissionId} value={submission.submissionId}>{`${formatDateTime(submission.submittedAtMs)} · ${submission.summary}`}</option>
            ))}
          </select>
        </label>
      </div>
      <label className="block space-y-1">
        <span className={TW_FIELD_LABEL}>{t('organizationMission.candidates.evidenceSummary')}</span>
        <textarea rows={2} value={summary} onChange={(event) => { setSummary(event.target.value); }} className={MISSION_TEXTAREA} />
      </label>
      <MissionActionFeedback state={action} />
      <div className="flex items-center justify-end gap-2">
        <button type="button" onClick={props.onClose} className={TW_BTN_SECONDARY}>{t('common.cancel')}</button>
        <button type="submit" disabled={!valid || action.busy} className={TW_BTN_PRIMARY}>{t('organizationMission.candidates.addEvidence')}</button>
      </div>
    </form>
  );
}

function CandidateItem({ candidate, view }: { readonly candidate: MissionCandidate; readonly view: StartedMissionView }): ReactElement {
  const { t } = useTranslation();
  const [adding, setAdding] = useState(false);
  const open = view.editable && view.plan.state === 'STARTED';
  return (
    <li data-testid={`candidate-${candidate.participationId}`} className={`${TW_SUB_CARD} p-3.5 space-y-3`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="text-xs font-semibold text-[var(--foreground)]">{view.nameOf(candidate.participationId, candidate.profileId)}</span>
        <span data-testid="candidate-response" className="text-[11px] text-[var(--muted-foreground)]">
          {candidate.joined ? t(RESPONSE_KEYS[candidate.effectiveResponse]) : t('organizationMission.candidates.notJoined')}
        </span>
      </div>
      {open && candidate.joined ? <ResponseForm candidate={candidate} view={view} /> : null}
      <div className="space-y-1">
        <h5 className="text-[11px] font-medium text-[var(--muted-foreground)]">{t('organizationMission.candidates.evidenceTitle')}</h5>
        {candidate.evidence.length === 0 ? (
          <p className="text-[11px] text-[var(--muted-foreground)]">{t('organizationMission.candidates.noEvidence')}</p>
        ) : (
          <ul className="space-y-1">
            {candidate.evidence.map((evidence) => (
              <li key={evidence.evidenceId} className="text-xs text-[var(--foreground)]">
                <span className="font-medium">{t(EVIDENCE_KEYS[evidence.kind])}</span>
                {` · ${evidence.summary}`}
              </li>
            ))}
          </ul>
        )}
      </div>
      {open && adding ? <EvidenceForm candidate={candidate} view={view} onClose={() => { setAdding(false); }} /> : null}
      {open && !adding ? (
        <button type="button" onClick={() => { setAdding(true); }} className={TW_BTN_SECONDARY}>
          <PlusIcon className="w-3.5 h-3.5" />
          <span>{t('organizationMission.candidates.addEvidence')}</span>
        </button>
      ) : null}
    </li>
  );
}

/** Leader candidates of the started plan: their responses and evidence. */
export function MissionCandidates({ view }: { readonly view: StartedMissionView }): ReactElement | null {
  const { t } = useTranslation();
  if (view.plan.candidates.length === 0) return null;
  return (
    <section aria-label={t('organizationMission.candidates.title')} className={`${TW_CARD} p-5 space-y-3`}>
      <h3 className="text-sm font-semibold text-[var(--foreground)]">{t('organizationMission.candidates.title')}</h3>
      <ul className="space-y-2">
        {view.plan.candidates.map((candidate) => (
          <CandidateItem key={candidate.participationId} candidate={candidate} view={view} />
        ))}
      </ul>
    </section>
  );
}
