import { useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { OrganizationMissionSummary } from '../../../api/organizationMissionTypes';
import { MISSION_TEXT_MAX_BYTES, isBoundedText } from '../../../api/organizationMissionWire';
import { TW_BTN_PRIMARY, TW_BTN_SECONDARY, TW_CARD, TW_FIELD_LABEL, TW_SUB_CARD } from '../../../styles/twTokens';
import { PlusIcon } from '../../icons/MonolineIcons';
import { formatDateTime } from '../organizationLedgerUi';
import { MissionActionFeedback } from './MissionActionFeedback';
import { missionOutcomeLine } from './missionText';
import { useMissionAction } from './useMissionAction';
import { MISSION_TEXTAREA } from './missionStyles';

function MissionStartForm(props: { readonly onCreate: (purpose: string) => Promise<void> }): ReactElement {
  const { t } = useTranslation();
  const [purpose, setPurpose] = useState('');
  const action = useMissionAction();
  const valid = isBoundedText(purpose, MISSION_TEXT_MAX_BYTES);
  return (
    <form
      aria-label={t('organizationMission.start.title')}
      className={`${TW_CARD} p-5 space-y-3`}
      onSubmit={(event) => {
        event.preventDefault();
        if (valid) action.run(() => props.onCreate(purpose));
      }}
    >
      <div className="space-y-1">
        <h3 className="text-sm font-semibold text-[var(--foreground)]">{t('organizationMission.start.title')}</h3>
        <p className="text-xs text-[var(--muted-foreground)] leading-relaxed">{t('organizationMission.start.body')}</p>
      </div>
      <label className="block space-y-1">
        <span className={TW_FIELD_LABEL}>{t('organizationMission.start.purposeLabel')}</span>
        <textarea
          rows={2}
          value={purpose}
          placeholder={t('organizationMission.start.purposePlaceholder')}
          onChange={(event) => {
            setPurpose(event.target.value);
          }}
          className={MISSION_TEXTAREA}
        />
      </label>
      {purpose.length > 0 && !valid ? (
        <p className="text-[11px] text-[var(--error)]">{t('organizationMission.start.purposeInvalid', { max: MISSION_TEXT_MAX_BYTES })}</p>
      ) : null}
      <MissionActionFeedback state={action} />
      <div className="flex justify-end">
        <button type="submit" disabled={!valid || action.busy} className={TW_BTN_PRIMARY}>
          <PlusIcon className="w-3.5 h-3.5" />
          <span>{t('organizationMission.start.submit')}</span>
        </button>
      </div>
    </form>
  );
}

function MissionHistory(props: {
  readonly missions: readonly OrganizationMissionSummary[];
  readonly onView: (missionId: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  const closed = props.missions.filter((summary) => summary.state === 'CLOSED');
  return (
    <section aria-label={t('organizationMission.history.title')} className="space-y-2">
      <h3 className="text-sm font-semibold text-[var(--foreground)]">{t('organizationMission.history.title')}</h3>
      {closed.length === 0 ? (
        <p className="text-xs text-[var(--muted-foreground)]">{t('organizationMission.history.empty')}</p>
      ) : (
        <ul className="space-y-2">
          {closed.map((summary) => (
            <li key={summary.missionId} className={`${TW_SUB_CARD} flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5`}>
              <div className="min-w-0 space-y-0.5">
                <div className="text-xs font-medium text-[var(--foreground)] truncate">{summary.purpose}</div>
                <div className="text-[11px] text-[var(--muted-foreground)]">
                  {missionOutcomeLine(t, summary)}
                  {summary.closedAtMs !== null ? ` · ${t('organizationMission.history.closedOn', { time: formatDateTime(summary.closedAtMs) })}` : ''}
                </div>
              </div>
              <button
                type="button"
                aria-label={t('organizationMission.history.viewAria', { purpose: summary.purpose })}
                onClick={() => {
                  props.onView(summary.missionId);
                }}
                className={TW_BTN_SECONDARY}
              >
                {t('organizationMission.history.view')}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** No open mission: invite the next one, and list how earlier missions ended. */
export function MissionIdle(props: {
  readonly missions: readonly OrganizationMissionSummary[];
  readonly editable: boolean;
  readonly onCreate: (purpose: string) => Promise<void>;
  readonly onView: (missionId: string) => void;
}): ReactElement {
  return (
    <div className="space-y-5">
      {props.editable ? <MissionStartForm onCreate={props.onCreate} /> : null}
      <MissionHistory missions={props.missions} onView={props.onView} />
    </div>
  );
}
